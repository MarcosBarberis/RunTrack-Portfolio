import { useRef, useState, type ReactNode } from "react";
import { Bold, Heading1, Heading2, Image, Italic, Link2, List, ListOrdered, Minus, MousePointerClick, UserRound } from "lucide-react";
import { emailMarkupToHtml } from "../../utils/emailMarkup";

type Props = {
  value: string;
  onChange: (v: string) => void;
  maxLength?: number;
  /** Nombre de ejemplo para la vista previa de {nombre}. */
  sampleName?: string;
  subject?: string;
};

/**
 * Editor de comunicados: barra de formato que escribe el formato simple (negrita, títulos,
 * listas, links, botón, imagen) y vista previa de cómo llega el correo.
 */
export default function MarkupEditor({ value, onChange, maxLength = 10000, sampleName = "Lucía", subject }: Props) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const [tab, setTab] = useState<"write" | "preview">("write");

  /** Reemplaza la selección y deja seleccionado `selectText` (o el cursor al final). */
  function apply(build: (selected: string) => { text: string; selectText?: string }, block = false) {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const inner = build(value.slice(start, end));

    let pre = "";
    let post = "";
    if (block) {
      const before = value.slice(0, start);
      const after = value.slice(end);
      pre = before.length === 0 || before.endsWith("\n\n") ? "" : before.endsWith("\n") ? "\n" : "\n\n";
      post = after.length === 0 || after.startsWith("\n\n") ? "" : after.startsWith("\n") ? "\n" : "\n\n";
    }

    const next = value.slice(0, start) + pre + inner.text + post + value.slice(end);
    onChange(next.slice(0, maxLength));
    requestAnimationFrame(() => {
      el.focus();
      const base = start + pre.length;
      if (inner.selectText) {
        const i = base + inner.text.indexOf(inner.selectText);
        el.setSelectionRange(i, i + inner.selectText.length);
      } else {
        const pos = base + inner.text.length;
        el.setSelectionRange(pos, pos);
      }
    });
  }

  const wrap = (mark: string, placeholder: string) =>
    apply((sel) => ({ text: `${mark}${sel || placeholder}${mark}`, selectText: sel ? undefined : placeholder }));

  const lines = (prefix: (i: number) => string, placeholder: string) =>
    apply(
      (sel) => ({
        text: (sel || placeholder)
          .split("\n")
          .map((l, i) => prefix(i) + l.replace(/^(- |\d+[.)]\s+|#{1,2}\s+)/, ""))
          .join("\n"),
        selectText: sel ? undefined : placeholder,
      }),
      true
    );

  const tools: { icon: ReactNode; label: string; run: () => void }[] = [
    { icon: <Bold className="h-4 w-4" />, label: "Negrita", run: () => wrap("**", "texto en negrita") },
    { icon: <Italic className="h-4 w-4" />, label: "Cursiva", run: () => wrap("*", "texto en cursiva") },
    { icon: <Heading1 className="h-4 w-4" />, label: "Título", run: () => lines(() => "# ", "Título") },
    { icon: <Heading2 className="h-4 w-4" />, label: "Subtítulo", run: () => lines(() => "## ", "Subtítulo") },
    { icon: <List className="h-4 w-4" />, label: "Lista", run: () => lines(() => "- ", "Primer punto\nSegundo punto") },
    { icon: <ListOrdered className="h-4 w-4" />, label: "Lista numerada", run: () => lines((i) => `${i + 1}. `, "Primer paso\nSegundo paso") },
    {
      icon: <Link2 className="h-4 w-4" />,
      label: "Link",
      run: () => apply((sel) => ({ text: `[${sel || "texto del link"}](https://)`, selectText: "https://" })),
    },
    {
      icon: <MousePointerClick className="h-4 w-4" />,
      label: "Botón",
      run: () => apply((sel) => ({ text: `[[${sel || "Ver más"}|https://]]`, selectText: "https://" }), true),
    },
    {
      icon: <Image className="h-4 w-4" />,
      label: "Imagen (link)",
      run: () => apply(() => ({ text: "![](https://)", selectText: "https://" }), true),
    },
    { icon: <Minus className="h-4 w-4" />, label: "Separador", run: () => apply(() => ({ text: "---" }), true) },
    { icon: <UserRound className="h-4 w-4" />, label: "Nombre del runner", run: () => apply(() => ({ text: "{nombre}" })) },
  ];

  const previewHtml = emailMarkupToHtml(value.replace(/\{nombre\}/gi, sampleName));

  const preview = (
    <div className="overflow-hidden rounded-2xl border border-slate-700 bg-white">
      <div className="border-b border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-500">
        <div>
          <b className="text-slate-700">De:</b> AF Running
        </div>
        <div className="truncate">
          <b className="text-slate-700">Asunto:</b> {(subject || "(sin asunto)").replace(/\{nombre\}/gi, sampleName)}
        </div>
      </div>
      <div className="max-h-[520px] overflow-y-auto px-5 py-5" style={{ fontFamily: "Arial, Helvetica, sans-serif" }}>
        {value.trim() ? (
          <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
        ) : (
          <p className="text-sm text-slate-400">La vista previa aparece acá mientras escribís.</p>
        )}
        <hr className="my-5 border-slate-200" />
        <p className="text-xs leading-relaxed text-slate-500">
          Recibís este correo porque sos parte de AF Running.
          <br />
          <span className="text-emerald-600">afrunning.vercel.app</span>
        </p>
      </div>
    </div>
  );

  return (
    <div className="space-y-2">
      <div className="flex rounded-xl border border-slate-700 bg-slate-900/60 p-1 lg:hidden">
        {(["write", "preview"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`flex-1 rounded-lg py-1.5 text-sm font-semibold ${tab === t ? "bg-primary-600 text-white" : "text-slate-400"}`}
          >
            {t === "write" ? "Escribir" : "Vista previa"}
          </button>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className={tab === "preview" ? "hidden lg:block" : ""}>
          <div className="flex flex-wrap gap-1 rounded-t-xl border border-b-0 border-slate-700 bg-slate-800/80 p-1.5" role="toolbar" aria-label="Formato">
            {tools.map((t) => (
              <button
                key={t.label}
                type="button"
                onClick={t.run}
                title={t.label}
                aria-label={t.label}
                className="rounded-lg p-2 text-slate-300 hover:bg-slate-700 hover:text-white"
              >
                {t.icon}
              </button>
            ))}
          </div>
          <textarea
            id="email-body"
            ref={ref}
            value={value}
            maxLength={maxLength}
            rows={16}
            onChange={(e) => onChange(e.target.value)}
            className="w-full resize-y rounded-b-xl border border-slate-700 bg-slate-800 px-4 py-3 font-mono text-sm leading-relaxed text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary-500/40"
          />
          <div className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
            <span>
              <code className="rounded bg-slate-800 px-1 text-slate-300">{"{nombre}"}</code> se reemplaza por el nombre de cada runner. Una línea
              en blanco separa párrafos.
            </span>
            <span>
              {value.length}/{maxLength}
            </span>
          </div>
        </div>
        <div className={tab === "write" ? "hidden lg:block" : ""}>{preview}</div>
      </div>
    </div>
  );
}
