import { after } from "next/server";
import { DOCUMENT_BYTES_MAX } from "#src/domain/documents/document.js";
import { DomainError } from "#src/domain/errors.js";
import { addDocument, listDocuments, processDocument } from "#src/features/documents/service.js";
import { authenticatedRoute, readForm } from "#src/lib/http.js";

/** @typedef {{ actor: import("#src/lib/auth.js").Actor, params: { id: string }, request: Request }} Context */

export const GET = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params }) => Response.json({ documents: await listDocuments(actor, params.id) }),
);

export const POST = authenticatedRoute(
  /** @param {Context} context */
  async ({ actor, params, request }) => {
    // Os campos de texto e o próprio formato ocupam pouco além do arquivo.
    const form = await readForm(request, DOCUMENT_BYTES_MAX + 64 * 1024);
    const file = form.get("file");
    if (!(file instanceof File)) throw new DomainError("INVALID_INPUT");
    const document = await addDocument(actor, params.id, {
      fileName: file.name,
      bytes: new Uint8Array(await file.arrayBuffer()),
      details: { name: form.get("name"), description: form.get("description") ?? "" },
    });
    after(() => processDocument(document.id));
    return Response.json({ document }, { status: 201 });
  },
);
