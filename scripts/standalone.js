"use strict";

// Bundle the offline demo for sharing. The output contains only the public
// example. Never read user-selected CSV files or search the current directory.
const { readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { createHash } = require("node:crypto");
const read = name => readFileSync(join(__dirname, "..", name), "utf8").replace(/\r\n/g, "\n");

function standalone() {
  const scripts = ["forecast-audit.js", "report.js"].map(read);
  const allowed = scripts.map(s => "'sha256-" + createHash("sha256").update(s).digest("base64") + "'");
  const icon = "data:image/svg+xml;base64," + Buffer.from(read("mark.svg")).toString("base64");
  const body = scripts.map(s => "<script>" + s + "</script>").join("\n");
  return read("index.html")
    .replace(/  <script defer src="[^"]+"><\/script>\n/g, "")
    .replaceAll("mark.svg", icon)
    .replace("script-src 'self'", "script-src " + allowed.join(" "))
    .replace('<link rel="stylesheet" href="report.css">', () => "<style>" + read("report.css") + "</style>")
    .replace("</body>", () => body + "\n<!--\n" + read("LICENSE") + "\n-->\n</body>");
}
if (require.main === module) {
  const file = process.argv[2] || "forecast-audit.html";
  writeFileSync(file, standalone(), {flag: "wx"});
  console.log(file);
}
module.exports = standalone;
