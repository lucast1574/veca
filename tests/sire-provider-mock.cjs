// Explicit, isolated local QA only; never loaded by the production entrypoint.
if (process.env.NODE_ENV !== "test")
  throw new Error("SIRE mock requires NODE_ENV=test");
const nativeFetch = globalThis.fetch;
const jobs = new Map();
const closingAttempts = new Map();
const ruc = "20616656156";
const response = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const text = (period, book, changed) => {
  const header = Array(40).fill("");
  header[0] = "RUC";
  header[2] = "Periodo";
  const make = (number) => {
    const cells = Array(40).fill("");
    Object.assign(cells, {
      0: ruc,
      2: period.replace("-", ""),
      4: `05/${period.slice(5, 7)}/${period.slice(0, 4)}`,
      6: "01",
      7: "FQA",
    });
    cells[book === "sales" ? 8 : 9] = String(number);
    cells[book === "sales" ? 11 : 12] = "20100066603";
    if (book === "purchases") {
      cells[13] = "Proveedor QA local";
      cells[14] = "100.00";
      cells[15] = "18.00";
    } else {
      cells[12] = "Cliente QA local";
      cells[14] = "100.00";
      cells[16] = number === 4 ? (changed ? "11.00" : "10.00") : "18.00";
    }
    cells[book === "sales" ? 25 : 24] =
      number === 3
        ? "117.00"
        : number === 4
          ? changed
            ? "111.00"
            : "110.00"
          : "118.00";
    cells[book === "sales" ? 26 : 25] = "PEN";
    return cells.join("|");
  };
  return [
    header.join("|"),
    ...[1, 2, ...(book === "sales" ? [3, 4] : [])].map(make),
  ].join("\n");
};
globalThis.fetch = async (input, options = {}) => {
  const url = new URL(String(input));
  const prefix = `/api/v1/issuer/issuers/${ruc}/sire/`;
  if (url.host !== "api.apisunat.net" || !url.pathname.startsWith(prefix))
    return nativeFetch(input, options);
  if (url.pathname.endsWith("/connection"))
    return response({ configured: true });
  if (url.pathname === `${prefix}closing`) {
    const submitting = options.method === "POST";
    const { period, book, confirm, noNonDomiciledOperations } = submitting
      ? JSON.parse(options.body)
      : Object.fromEntries(url.searchParams);
    if (period === "2026-02") return new Response("Not found", { status: 404 });
    if (period === "2026-03")
      return response({
        ruc: "20131312955",
        period,
        book,
        status: "proposal",
        receiptAvailable: false,
      });
    const key = `${period}-${book}`;
    if (submitting) {
      if (
        confirm !== true ||
        noNonDomiciledOperations !==
          (book === "purchases" ? true : undefined) ||
        options.headers["Idempotency-Key"] !==
          `veca-sire-closing-${ruc}-${book}-${period}`
      )
        return response({ error: { code: "INVALID_QA_REQUEST" } }, 400);
      closingAttempts.set(key, "preliminary");
      if (period === "2026-07")
        return response({ error: { code: "SIRE_CLOSING_UNCONFIRMED" } }, 409);
      return response({
        ruc,
        period,
        book,
        status: "pending",
        receiptAvailable: false,
      });
    }
    const status =
      period === "2026-01"
        ? "generated"
        : (closingAttempts.get(key) ?? "proposal");
    return response({
      ruc,
      period,
      book,
      status,
      receiptAvailable: false,
    });
  }
  if (url.pathname.endsWith("/proposals") && options.method === "POST") {
    const { period, book } = JSON.parse(options.body);
    if (period === "2026-05")
      return new Response("<html>Servicio no disponible</html>", {
        status: 503,
        headers: { "Content-Type": "text/html" },
      });
    const job = `v1.qa.${String(jobs.size)}.sire`;
    const changed =
      book === "sales" &&
      [...jobs.values()].some(
        (previous) => previous.period === period && previous.book === book,
      );
    jobs.set(job, { period, book, polls: 0, changed });
    return response({ job, ruc, period, book, status: "pending" }, 201);
  }
  const job = decodeURIComponent(url.pathname.split("/").at(-1));
  const state = jobs.get(job);
  if (!state) return response({ error: { code: "SIRE_INVALID_JOB" } }, 400);
  state.polls++;
  const metadata = {
    job,
    ruc: state.period === "2026-01" ? "20131312955" : ruc,
    period: state.period,
    book: state.book,
  };
  if (state.polls === 1) return response({ ...metadata, status: "pending" });
  return response({
    ...metadata,
    status: "ready",
    files:
      state.period === "2026-04"
        ? []
        : [
            {
              name: "propuesta.txt",
              text: text(state.period, state.book, state.changed),
            },
          ],
  });
};
