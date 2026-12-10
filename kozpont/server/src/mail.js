// E-mailek (megerősítés, jelszó-visszaállítás, ticket-válasz). SMTP nélkül a naplóba írja őket.
import nodemailer from 'nodemailer';
import { config } from './config.js';
import { escapeHtml } from './util.js';

let transport;
function getTransport() {
  if (!config.smtp.host) return null;
  transport ??= nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: config.smtp.secure,
    auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
  });
  return transport;
}

/** A tesztek ide gyűjtik az elküldött leveleket. */
export const outbox = [];

function layout(title, intro, button, link, outro) {
  return `<!doctype html><html lang="hu"><body style="margin:0;background:#140e30;font-family:Segoe UI,Arial,sans-serif;color:#f3f1ff">
<div style="max-width:520px;margin:0 auto;padding:32px 20px">
  <div style="font-size:22px;font-weight:800;letter-spacing:2px;color:#c9c4ff">LUNARYA</div>
  <div style="background:#2a2166;border-radius:16px;padding:28px;margin-top:18px">
    <h1 style="margin:0 0 12px;font-size:20px">${escapeHtml(title)}</h1>
    <p style="color:#d9d5f5;line-height:1.6">${intro}</p>
    ${button ? `<p style="margin:26px 0"><a href="${escapeHtml(link)}" style="background:#6d64e8;color:#fff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600">${escapeHtml(button)}</a></p>
    <p style="color:#908ac8;font-size:12px;word-break:break-all">Ha a gomb nem működik, másold be ezt a böngészőbe:<br>${escapeHtml(link)}</p>` : ''}
    ${outro ? `<p style="color:#b8b2e6;font-size:13px;line-height:1.6">${outro}</p>` : ''}
  </div>
  <p style="color:#6e6a9c;font-size:12px;margin-top:18px">Lunarya Központ · lunarya.hu · Készítők: Imperiu4s és Noemi</p>
</div></body></html>`;
}

async function send(to, subject, html, textBody) {
  outbox.push({ to, subject, text: textBody });
  if (outbox.length > 50) outbox.shift();
  const t = getTransport();
  if (!t) {
    console.log(`[e-mail] ${to} – ${subject}\n${textBody}\n`);
    return;
  }
  try {
    await t.sendMail({ from: config.mailFrom, to, subject, html, text: textBody });
  } catch (e) {
    console.error(`[e-mail] Nem sikerült elküldeni (${to}): ${e.message}`);
  }
}

export function sendVerify(user, token) {
  const link = `${config.publicUrl}/megerosites?token=${encodeURIComponent(token)}`;
  return send(
    user.email,
    'Erősítsd meg az e-mail-címed – Lunarya',
    layout(
      `Szia, ${user.username}!`,
      'Köszönjük, hogy regisztráltál a Lunarya Központba. Kattints a gombra az e-mail-címed megerősítéséhez.',
      'E-mail-cím megerősítése',
      link,
      'A link 48 óráig érvényes. Ha nem te regisztráltál, nyugodtan hagyd figyelmen kívül ezt a levelet.',
    ),
    `Szia, ${user.username}!\n\nErősítsd meg az e-mail-címed: ${link}\n\nA link 48 óráig érvényes.`,
  );
}

export function sendEmailChange(user, newEmail, token) {
  const link = `${config.publicUrl}/megerosites?token=${encodeURIComponent(token)}`;
  return send(
    newEmail,
    'Új e-mail-cím megerősítése – Lunarya',
    layout(
      `Szia, ${user.username}!`,
      'Ezt az e-mail-címet adták meg a Lunarya fiókodhoz. Kattints a gombra, hogy ez legyen az új címed.',
      'Új cím megerősítése',
      link,
      'A link 48 óráig érvényes.',
    ),
    `Erősítsd meg az új e-mail-címed: ${link}`,
  );
}

export function sendReset(user, token) {
  const link = `${config.publicUrl}/uj-jelszo?token=${encodeURIComponent(token)}`;
  return send(
    user.email,
    'Új jelszó beállítása – Lunarya',
    layout(
      `Szia, ${user.username}!`,
      'Jelszó-visszaállítást kértek a Lunarya fiókodhoz. Az alábbi gombbal új jelszót állíthatsz be.',
      'Új jelszó beállítása',
      link,
      'A link 1 óráig érvényes. Ha nem te kérted, hagyd figyelmen kívül – a jelszavad nem változik.',
    ),
    `Új jelszót itt állíthatsz be (1 óráig érvényes): ${link}`,
  );
}

export function sendTicketReply(user, ticket, body) {
  const link = `${config.publicUrl}/ticketek/${ticket.id}`;
  return send(
    user.email,
    `Válasz érkezett a ticketedre (#${ticket.id}) – Lunarya`,
    layout(
      `#${ticket.id} · ${ticket.subject}`,
      `A csapatunk válaszolt:<br><br><span style="white-space:pre-wrap">${escapeHtml(body.slice(0, 1500))}</span>`,
      'Ticket megnyitása',
      link,
    ),
    `Válasz érkezett a #${ticket.id} ticketedre:\n\n${body}\n\n${link}`,
  );
}

/** Hírlevél egy új felhívásról azoknak, akik ehhez hozzájárultak (sorban, hogy az SMTP ne fulladjon le). */
export async function sendNewsletter(users, news) {
  const link = config.websiteUrl ? `${config.websiteUrl}/hirek/${news.id}` : `${config.publicUrl}/fiok`;
  const plain = String(news.body).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  for (const user of users) {
    await send(
      user.email,
      `${news.title} – Lunarya`,
      layout(
        news.title,
        `<span style="white-space:pre-wrap">${escapeHtml(plain.slice(0, 1500))}</span>`,
        'Elolvasom',
        link,
        `Ezt a levelet azért kaptad, mert a Lunarya Központ beállításaiban feliratkoztál a hírlevélre. Leiratkozni ugyanott tudsz: ${escapeHtml(config.publicUrl)}/fiok/beallitasok`,
      ),
      `${news.title}\n\n${plain}\n\n${link}\n\nLeiratkozás: ${config.publicUrl}/fiok/beallitasok`,
    );
  }
}
