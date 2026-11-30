// Forwards the old Flightwatch address to FareFall, keeping the path and query,
// so /u/<token> links in old emails still open the right page.
const NEW_HOST = "farefall.aidentjhodgson.workers.dev";

export default {
  fetch(request) {
    const url = new URL(request.url);
    url.host = NEW_HOST;
    url.protocol = "https:";
    const status = request.method === "GET" || request.method === "HEAD" ? 301 : 308;
    return Response.redirect(url.toString(), status);
  },
};
