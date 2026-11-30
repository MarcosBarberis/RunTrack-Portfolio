// Mismo formato que RunTrack.Api/Services/Campaigns/EmailMarkup.cs, para la vista previa.
// Todo el texto se codifica antes de aplicar el formato: no se puede inyectar HTML.

const TEXT = "color:#1e293b;font-size:15px;line-height:1.6";

const encode = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const IMAGE_LINE = /^!\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)$/;
const BUTTON_LINE = /^\[\[([^\]|]+)\|((?:https?:\/\/|mailto:)[^\]\s]+)\]\]$/;
const ORDERED = /^\d+[.)]\s+/;

function inline(raw: string): string {
  let s = encode(raw);
  s = s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, '<a href="$2" style="color:#16a34a;text-decoration:underline">$1</a>');
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?![*\w])/g, "<em>$1</em>");
  return s;
}

export function emailMarkupToHtml(body: string): string {
  const out: string[] = [];
  for (const block of body.replace(/\r\n/g, "\n").split("\n\n")) {
    const lines = block.split("\n").map((l) => l.trimEnd()).filter((l) => l.length > 0);
    if (lines.length === 0) continue;
    const first = lines[0].trim();
    const img = lines.length === 1 ? IMAGE_LINE.exec(first) : null;
    const btn = lines.length === 1 ? BUTTON_LINE.exec(first) : null;

    if (lines.length === 1 && first === "---") out.push('<hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0">');
    else if (img)
      out.push(`<p style="margin:0 0 16px"><img src="${encode(img[2])}" alt="${encode(img[1])}" style="max-width:100%;height:auto;border-radius:12px;display:block"></p>`);
    else if (btn)
      out.push(
        `<p style="margin:4px 0 18px"><a href="${encode(btn[2])}" style="display:inline-block;background:#16a34a;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 22px;border-radius:10px;font-size:15px">${encode(btn[1].trim())}</a></p>`
      );
    else if (lines.length === 1 && first.startsWith("## ")) out.push(`<h3 style="margin:8px 0 10px;color:#0f172a;font-size:17px">${inline(first.slice(3))}</h3>`);
    else if (lines.length === 1 && first.startsWith("# ")) out.push(`<h2 style="margin:8px 0 12px;color:#0f172a;font-size:21px">${inline(first.slice(2))}</h2>`);
    else if (lines.every((l) => l.trimStart().startsWith("- ")))
      out.push(`<ul style="margin:0 0 14px;padding-left:22px;list-style-type:disc;${TEXT}">${lines.map((l) => `<li>${inline(l.trimStart().slice(2))}</li>`).join("")}</ul>`);
    else if (lines.every((l) => ORDERED.test(l.trimStart())))
      out.push(`<ol style="margin:0 0 14px;padding-left:22px;list-style-type:decimal;${TEXT}">${lines.map((l) => `<li>${inline(l.trimStart().replace(ORDERED, ""))}</li>`).join("")}</ol>`);
    else out.push(`<p style="margin:0 0 14px;${TEXT}">${lines.map(inline).join("<br>")}</p>`);
  }
  return out.join("");
}
