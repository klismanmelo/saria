import { randomUUID } from "node:crypto";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { MCP_SCHEMAS, createMcpServer } from "./mcp-server.js";
import { describeContext, describeDiagram, describeDocuments, describePassages } from "./prompt.js";
import { explain } from "./service.js";
import { passagePath } from "#src/domain/documents/document.js";
import { listContext } from "#src/features/context/service.js";
import { getDiagram, getSuggestion, listDiagrams, proposeChanges, proposeDiagram, proposeRules } from "#src/features/diagrams/service.js";
import { listDocuments, readPassages, searchProjectKnowledge } from "#src/features/documents/service.js";
import { getProject, listProjects } from "#src/features/projects/service.js";
import { describeExecution } from "#src/features/simulation/explain.js";
import { getExecution, simulateWritten } from "#src/features/simulation/service.js";
import { env } from "#src/lib/env.js";

/** @typedef {import("#src/lib/auth.js").Actor} Actor */

/** @type {Record<string, string>} */
const STATUS = {
  PENDING: "Ainda espera revisão.",
  ACCEPTED: "Aceita inteira.",
  PARTIAL: "Aceita em parte. Leia o diagrama para ver o resultado.",
  REJECTED: "Recusada. Nada mudou.",
};

/** @param {string} projectId @param {{ id: string, diagramId: string | null }} proposal */
const reviewUrl = (projectId, { id, diagramId }) =>
  `${env().APP_URL}/projetos/${projectId}/${diagramId ? `diagramas/${diagramId}?proposta=${id}` : `propostas/${id}`}`;

/** @param {string} projectId @param {{ documentId: string, position: number }} passage */
const passageUrl = (projectId, passage) => env().APP_URL + passagePath(projectId, passage);

/** @param {string} id @param {string} projectId @param {string | null} diagramId */
const delivered = (id, projectId, diagramId) =>
  JSON.stringify({ proposal_id: id, situacao: "Entregue para revisão. Nada mudou ainda.", revisar_em: reviewUrl(projectId, { id, diagramId }) });

/** @param {string} projectId @param {string} diagramId @param {Parameters<typeof describeExecution>[0]} execution */
const simulated = (projectId, diagramId, execution) =>
  `${describeExecution(execution)}\n${JSON.stringify({ ver_em: `${env().APP_URL}/projetos/${projectId}/diagramas/${diagramId}?simulacao=${execution.id}` })}`;

/** Cada ferramenta usa os serviços da SArIA, com as permissões da pessoa. @param {Actor} actor @param {string} name @param {unknown} input */
async function execute(actor, name, input) {
  switch (name) {
    case "list_projects": {
      MCP_SCHEMAS.list_projects.parse(input);
      const projects = await listProjects(actor);
      return JSON.stringify(projects.filter(({ archivedAt }) => !archivedAt).map(({ id, name: title, description }) => ({ id, nome: title, objetivo: description })));
    }
    case "read_project": {
      const { project_id: projectId } = MCP_SCHEMAS.read_project.parse(input);
      const [project, items, diagrams, documents] = await Promise.all([
        getProject(actor, projectId),
        listContext(actor, projectId),
        listDiagrams(actor, projectId),
        listDocuments(actor, projectId),
      ]);
      const list = diagrams.map(({ id, name: title, type }) => ({ id, name: title, type }));
      return `${describeContext(project, items)}\n${JSON.stringify({ diagramas: list, documentos: describeDocuments(documents) })}`;
    }
    case "read_diagram": {
      const { project_id: projectId, diagram_id: diagramId } = MCP_SCHEMAS.read_diagram.parse(input);
      return describeDiagram(await getDiagram(actor, { id: projectId, diagramId }));
    }
    case "search_documents": {
      const { project_id: projectId, query, document_id: documentId } = MCP_SCHEMAS.search_documents.parse(input);
      const found = await searchProjectKnowledge(actor, projectId, query, documentId || undefined);
      return JSON.stringify({ trechos: describePassages(found, (passage) => ({ documento: passage.name, link: passageUrl(projectId, passage) })) });
    }
    case "read_document": {
      const { project_id: projectId, document_id: documentId, from } = MCP_SCHEMAS.read_document.parse(input);
      const part = await readPassages(actor, { id: projectId, documentId }, from);
      const passages = describePassages(part.passages, (passage) => ({ link: passageUrl(projectId, passage) }));
      return JSON.stringify({ documento: part.name, trechos: passages, continua_em: part.next });
    }
    case "propose_new_diagram": {
      const { project_id: projectId, ...proposal } = MCP_SCHEMAS.propose_new_diagram.parse(input);
      return delivered(await proposeDiagram(actor, projectId, null, proposal), projectId, null);
    }
    case "propose_diagram_changes": {
      const { project_id: projectId, ...proposal } = MCP_SCHEMAS.propose_diagram_changes.parse(input);
      return delivered(await proposeChanges(actor, projectId, null, proposal), projectId, proposal.diagram_id);
    }
    case "propose_simulation_rules": {
      const { project_id: projectId, ...proposal } = MCP_SCHEMAS.propose_simulation_rules.parse(input);
      return delivered(await proposeRules(actor, projectId, null, proposal), projectId, proposal.diagram_id);
    }
    case "run_simulation": {
      const { project_id: projectId, diagram_id: diagramId, ...run } = MCP_SCHEMAS.run_simulation.parse(input);
      return simulated(projectId, diagramId, await simulateWritten(actor, { id: projectId, diagramId }, run));
    }
    case "read_simulation": {
      const { project_id: projectId, diagram_id: diagramId, simulation_id: executionId } = MCP_SCHEMAS.read_simulation.parse(input);
      return simulated(projectId, diagramId, await getExecution(actor, { id: projectId, diagramId, executionId: executionId || undefined }));
    }
    case "read_proposal": {
      const { project_id: projectId, proposal_id: suggestionId } = MCP_SCHEMAS.read_proposal.parse(input);
      const proposal = await getSuggestion(actor, { id: projectId, suggestionId });
      return JSON.stringify({
        situacao: STATUS[proposal.status],
        diagram_id: proposal.diagramId,
        ...(proposal.status === "PENDING" && { revisar_em: reviewUrl(projectId, proposal) }),
      });
    }
    default:
      return null;
  }
}

/** Erros previstos voltam ao Claude, para ele corrigir. Os outros ficam no registro do servidor. @param {unknown} error */
function explainSafely(error) {
  try {
    return explain(error);
  } catch {
    const reference = randomUUID();
    console.error(`[erro ${reference}]`, error);
    return JSON.stringify({ erro: "UNEXPECTED", referencia: reference });
  }
}

/** Atende um pedido MCP, sem guardar sessão. @param {Actor} actor @param {Request} request @param {unknown} body */
export async function handleMcp(actor, request, body) {
  const server = createMcpServer(async (name, input) => {
    try {
      const text = await execute(actor, name, input);
      return text === null
        ? { content: [{ type: "text", text: `Ferramenta desconhecida: ${name}` }], isError: true }
        : { content: [{ type: "text", text }] };
    } catch (error) {
      return { content: [{ type: "text", text: explainSafely(error) }], isError: true };
    }
  });
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request, { parsedBody: body });
}
