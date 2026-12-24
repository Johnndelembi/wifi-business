import { readFileSync } from "node:fs";
import https from "node:https";

/** Standard TLS validation, with an optional private CA and expected DNS name for local Omada. */
export async function controllerFetch(
  url: string,
  init: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<Response> {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || parsed.username !== "" || parsed.password !== "")
    throw new Error("Controller HTTPS is required.");
  const caFile = process.env.OMADA_CA_CERT_FILE ?? "";
  const servername = process.env.OMADA_TLS_SERVER_NAME ?? parsed.hostname;
  const ca = caFile === "" ? null : readFileSync(/* turbopackIgnore: true */ caFile);
  return new Promise((resolve, reject) => {
    const request = https.request(
      parsed,
      {
        method: init.method ?? "GET",
        headers: init.headers ?? {},
        servername,
        ...(ca === null ? {} : { ca }),
        timeout: 12_000,
      },
      (response) => {
        const chunks: Buffer[] = [];
        let length = 0;
        response.on("data", (chunk: Buffer) => {
          length += chunk.length;
          if (length > 4_194_304) {
            request.destroy(new Error("Controller response is too large."));
            return;
          }
          chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () => {
          const headers = new Headers();
          for (let index = 0; index < response.rawHeaders.length; index += 2) {
            const key = response.rawHeaders[index],
              value = response.rawHeaders[index + 1];
            if (typeof key === "string" && typeof value === "string") headers.append(key, value);
          }
          const status = response.statusCode ?? 502;
          if (status >= 300 && status < 400) {
            reject(new Error("Controller redirects are refused."));
            return;
          }
          resolve(
            new Response(status === 204 || status === 304 ? null : Buffer.concat(chunks), {
              status,
              headers,
            }),
          );
        });
      },
    );
    request.on("timeout", () => request.destroy(new Error("Controller request timed out.")));
    request.on("error", reject);
    if (typeof init.body === "string") request.write(init.body);
    request.end();
  });
}
