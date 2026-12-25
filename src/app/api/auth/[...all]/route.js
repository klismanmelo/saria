import { auth } from "#src/lib/auth.js";

/** @param {Request} request */
const handler = (request) => auth().handler(request);

export { handler as GET, handler as POST };
