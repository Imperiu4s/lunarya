// Ticketrendszer: a játékos ticketet nyit és válaszol, a csapat (support/admin) kezeli őket.
import { Router } from 'express';
import { q, tx, now } from '../db.js';
import { isStaff, requireUser } from '../auth.js';
import { sendTicketReply } from '../mail.js';
import { config } from '../config.js';
import { audit, fail, int, limit, text } from '../util.js';

const router = Router();
router.use(requireUser);

export const TICKET_CATEGORIES = {
  general: 'Általános kérdés',
  payment: 'Vásárlás, kredit',
  bug: 'Hibajelentés',
  report: 'Játékos jelentése',
  unban: 'Kitiltás fellebbezése',
  account: 'Fiók, kliens, launcher',
};
export const TICKET_STATUSES = {
  open: 'Nyitott',
  answered: 'Megválaszolva',
  waiting: 'Válaszra vár',
  closed: 'Lezárva',
};

function view(t, extra = {}) {
  return {
    id: t.id,
    category: t.category,
    subject: t.subject,
    status: t.status,
    username: t.username,
    assignedTo: t.assigned_name ?? null,
    createdAt: t.created_at,
    updatedAt: t.updated_at,
    closedAt: t.closed_at,
    messages: t.message_count,
    ...extra,
  };
}

const LIST_SQL = `SELECT t.*, u.username, a.username AS assigned_name,
  (SELECT COUNT(*) FROM ticket_messages m WHERE m.ticket_id = t.id) AS message_count
  FROM tickets t JOIN users u ON u.id = t.user_id LEFT JOIN users a ON a.id = t.assigned_to`;

function load(req, id) {
  const t = q.get(`${LIST_SQL} WHERE t.id = ?`, id);
  if (!t || (t.user_id !== req.user.id && !isStaff(req.user))) fail(404, 'Nincs ilyen ticket.');
  return t;
}

router.get('/meta', (_req, res) => {
  res.json({ categories: TICKET_CATEGORIES, statuses: TICKET_STATUSES });
});

router.get('/', (req, res) => {
  const all = req.query.all === '1' && isStaff(req.user);
  const status = String(req.query.status || '');
  const where = [];
  const params = [];
  if (!all) {
    where.push('t.user_id = ?');
    params.push(req.user.id);
  }
  if (status && TICKET_STATUSES[status]) {
    where.push('t.status = ?');
    params.push(status);
  } else if (all && status === 'active') {
    where.push("t.status != 'closed'");
  }
  const sql = `${LIST_SQL}${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY t.status = 'closed', t.updated_at DESC LIMIT 200`;
  res.json({ tickets: q.all(sql, ...params).map((t) => view(t)) });
});

router.post('/', (req, res) => {
  limit(`ticket|${req.user.id}`, 5, 3_600_000);
  const category = String(req.body?.category || '');
  if (!TICKET_CATEGORIES[category]) fail(400, 'Válassz kategóriát.', { field: 'category' });
  const subject = text(req.body?.subject, { min: 4, max: 120, field: 'subject', name: 'A tárgy' });
  const body = text(req.body?.message, { min: 10, max: 5000, field: 'message', name: 'Az üzenet' });
  const open = q.get("SELECT COUNT(*) AS n FROM tickets WHERE user_id = ? AND status != 'closed'", req.user.id).n;
  if (open >= 5) fail(400, 'Egyszerre legfeljebb 5 nyitott ticketed lehet.');
  const id = tx(() => {
    const t = now();
    const r = q.run(
      'INSERT INTO tickets (user_id, category, subject, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
      req.user.id,
      category,
      subject,
      'open',
      t,
      t,
    );
    q.run('INSERT INTO ticket_messages (ticket_id, user_id, staff, body, created_at) VALUES (?, ?, 0, ?, ?)', r.lastInsertRowid, req.user.id, body, t);
    return Number(r.lastInsertRowid);
  });
  res.status(201).json({ id });
});

router.get('/:id', (req, res) => {
  const t = load(req, int(req.params.id, { min: 1 }));
  const messages = q.all(
    `SELECT m.id, m.body, m.staff, m.created_at, u.username, u.role, u.skin_hash FROM ticket_messages m
     LEFT JOIN users u ON u.id = m.user_id WHERE m.ticket_id = ? ORDER BY m.id`,
    t.id,
  );
  res.json({
    ticket: view(t),
    messages: messages.map((m) => ({
      id: m.id,
      body: m.body,
      staff: Boolean(m.staff),
      username: m.username ?? 'Törölt felhasználó',
      role: m.role,
      skin: m.skin_hash ? `${config.publicUrl}/textures/skins/${m.skin_hash}.png` : null,
      createdAt: m.created_at,
    })),
  });
});

router.post('/:id/reply', async (req, res) => {
  limit(`reply|${req.user.id}`, 30, 600_000);
  const t = load(req, int(req.params.id, { min: 1 }));
  const staff = isStaff(req.user) && t.user_id !== req.user.id;
  if (t.status === 'closed' && !staff) fail(400, 'Ez a ticket le van zárva. Nyiss újat, ha még segítség kell.');
  const body = text(req.body?.message, { min: 2, max: 5000, field: 'message', name: 'Az üzenet' });
  tx(() => {
    const ts = now();
    q.run('INSERT INTO ticket_messages (ticket_id, user_id, staff, body, created_at) VALUES (?, ?, ?, ?, ?)', t.id, req.user.id, staff ? 1 : 0, body, ts);
    q.run(
      'UPDATE tickets SET status = ?, updated_at = ?, closed_at = NULL, assigned_to = COALESCE(assigned_to, ?) WHERE id = ?',
      staff ? 'answered' : 'open',
      ts,
      staff ? req.user.id : null,
      t.id,
    );
  });
  if (staff) {
    const owner = q.get('SELECT * FROM users WHERE id = ?', t.user_id);
    if (owner) sendTicketReply(owner, t, body);
  }
  res.json({ ok: true });
});

router.post('/:id/status', (req, res) => {
  const t = load(req, int(req.params.id, { min: 1 }));
  const status = String(req.body?.status || '');
  if (!TICKET_STATUSES[status]) fail(400, 'Érvénytelen állapot.');
  // a játékos csak lezárni tudja a saját ticketjét
  if (!isStaff(req.user) && status !== 'closed') fail(403, 'Ehhez nincs jogosultságod.');
  q.run('UPDATE tickets SET status = ?, updated_at = ?, closed_at = ? WHERE id = ?', status, now(), status === 'closed' ? now() : null, t.id);
  if (isStaff(req.user)) audit(req, 'ticket.status', t.id, { status });
  res.json({ ok: true });
});

router.post('/:id/assign', (req, res) => {
  if (!isStaff(req.user)) fail(403, 'Ehhez nincs jogosultságod.');
  const t = load(req, int(req.params.id, { min: 1 }));
  const to = req.body?.userId == null ? req.user.id : int(req.body.userId, { min: 1 });
  const staff = q.get("SELECT id FROM users WHERE id = ? AND role IN ('support','admin')", to);
  if (!staff) fail(400, 'Csak csapattaghoz rendelhető.');
  q.run('UPDATE tickets SET assigned_to = ?, updated_at = ? WHERE id = ?', to, now(), t.id);
  res.json({ ok: true });
});

export default router;
