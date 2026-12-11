// A Lunarya márkaelemek PNG-be renderelése (tools/gen_mod_brand.py használja)
// svg2png <in.svg> <out.png> <height> [bg #rrggbb]
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let data = std::fs::read(&a[1]).unwrap();
    let mut opt = resvg::usvg::Options::default();
    opt.fontdb_mut().load_system_fonts();
    let tree = resvg::usvg::Tree::from_data(&data, &opt).unwrap();
    let h: f32 = a[3].parse().unwrap();
    let s = tree.size();
    let scale = h / s.height();
    let (w, hh) = ((s.width() * scale).ceil() as u32, h.ceil() as u32);
    let mut pm = resvg::tiny_skia::Pixmap::new(w, hh).unwrap();
    if let Some(bg) = a.get(4) {
        let v = u32::from_str_radix(bg.trim_start_matches('#'), 16).unwrap();
        pm.fill(resvg::tiny_skia::Color::from_rgba8((v >> 16) as u8, (v >> 8) as u8, v as u8, 255));
    }
    resvg::render(&tree, resvg::tiny_skia::Transform::from_scale(scale, scale), &mut pm.as_mut());
    pm.save_png(&a[2]).unwrap();
}
