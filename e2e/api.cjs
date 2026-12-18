// Run in a separate process with no access to the developer's .env or SMTP.
const backend = require("node:module").createRequire(
  require.resolve("../backend/package.json"),
);
backend("dotenv").config = () => ({ parsed: {} });
const mail = backend("nodemailer");
const createTransport = mail.createTransport.bind(mail);
mail.createTransport = () => createTransport({ jsonTransport: true });
const server = backend("./app");
server.once("listening", () => process.send(server.address().port));
process.on("disconnect", () => process.exit());
