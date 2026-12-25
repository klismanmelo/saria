import { getDocumentFile } from "#src/features/documents/service.js";
import { authenticatedRoute } from "#src/lib/http.js";

const TYPES = { PDF: "application/pdf", TXT: "text/plain", MARKDOWN: "text/markdown" };

/** Sempre baixa: um arquivo enviado por alguém nunca abre dentro da SArIA. */
export const GET = authenticatedRoute(
  /** @param {{ actor: import("#src/lib/auth.js").Actor, params: { id: string, documentId: string } }} context */
  async ({ actor, params }) => {
    const { fileName, type, bytes } = await getDocumentFile(actor, params);
    return new Response(bytes, {
      headers: {
        "content-type": TYPES[type],
        "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(fileName).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`)}`,
        "cache-control": "private, no-store",
      },
    });
  },
);
