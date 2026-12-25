// A tiny rental site: a result page, two ads, a contact form that counts what it receives.
import { createServer } from "node:http";

const page = (title, body) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>${title}</title></head><body>${body}</body></html>`;
const FLATS = {
  100001: { title: "Helle Wohnung am Park", line: "62 m² · 2 Zi.", cold: "900 €", warm: "1.100 €", place: "22765 Hamburg Ottensen" },
  100002: { title: "TAUSCHWOHNUNG 2 Zimmer", line: "60 m² · 2 Zi.", cold: "700 €", warm: "900 €", place: "22301 Hamburg Winterhude" },
};

export function startSite(port) {
  const received = [];
  const server = createServer(async (req, res) => {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    const send = (html) => res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(html);
    const id = url.pathname.match(/\d{6}/)?.[0];
    if (url.pathname === "/flats") return send(page("Wohnungen", `<h1>Wohnungen</h1><div>${Object.entries(FLATS).map(([i, f]) => `<article><h2><a href="/ad/${i}">${f.title}</a></h2><p>${f.place}</p><p>${f.line}</p><p>${f.cold}</p></article>`).join("")}</div>`));
    if (req.method === "POST") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = Buffer.concat(chunks).toString("utf8");
      received.push({ id, message: body.match(/name="message"\r\n\r\n([\s\S]*?)\r\n--/)?.[1].replace(/\r\n/g, "\n"), file: body.match(/filename="([^"]*)"/)?.[1] });
      return send(page("Gesendet", "<h1>Deine Nachricht wurde gesendet</h1>"));
    }
    const f = FLATS[id];
    if (!f) return res.writeHead(404).end();
    send(page(f.title, `<h1>${f.title}</h1><p>${f.cold}</p><p>Beispielweg 4,<br>${f.place}</p><p>Wohnfläche<br>${f.line.split(" ·")[0]}</p><p>Zimmer<br>2</p><p>Warmmiete<br>${f.warm}</p><p>Balkon</p><p>${"Ruhige, helle Wohnung mit gutem Schnitt. ".repeat(90)}</p>
      <form method="post" action="/contact/${id}" enctype="multipart/form-data"><label>Deine Nachricht<textarea name="message"></textarea></label><label>Anhang<input type="file" name="file"></label><button>Nachricht senden</button></form>`));
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({ received, close: () => server.close() })));
}
