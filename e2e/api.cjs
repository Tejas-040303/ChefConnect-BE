// Run in a separate process with no access to the developer's .env or SMTP.
const backend = require("node:module").createRequire(
  require.resolve("../backend/package.json"),
);
backend("dotenv").config = () => ({ parsed: {} });
const mail = backend("nodemailer");
const createTransport = mail.createTransport.bind(mail);
mail.createTransport = () => {
  const transport = createTransport({ jsonTransport: true });
  const send = transport.sendMail.bind(transport);
  transport.sendMail = async (message, ...args) => {
    if (message.subject === "Password Reset Request") {
      process.send({
        otp: message.html.match(/\b\d{6}\b/)?.[0],
        token: message.html.match(/reset-password\/([a-f0-9]{64})/)?.[1],
      });
    }
    return send(message, ...args);
  };
  return transport;
};
// Exercise the real multipart handlers with an in-memory image provider.
const { Writable } = require("node:stream");
const cloud = backend("cloudinary").v2.uploader;
let id = 0;
cloud.upload_stream = (options, callback) => {
  const chunks = [];
  return new Writable({
    write(chunk, encoding, next) { chunks.push(chunk); next(); },
    final(next) {
      const bytes = Buffer.concat(chunks);
      callback(null, {
        bytes: bytes.length, public_id: options.folder + "/" + ++id,
        secure_url: "data:image/png;base64," + bytes.toString("base64"),
      });
      next();
    },
  });
};
cloud.destroy = async () => ({ result: "ok" });
const { config, matrix } = require("./travel-fixture.cjs");
if (process.env.CHEF_DEMO === "true") {
  const zones = JSON.parse(config.TRAVEL_ZONES);
  zones[0].areas = [[73.6, 18.3, 74.1, 18.8]];
  zones[0].exclude = [];
  config.TRAVEL_ZONES = JSON.stringify(zones);
}
if (process.env.BOOKING_TRAVEL === 'enforce' && process.env.CHEF_DEMO !== 'true') {
  config.MARKETPLACE_REGIONS = JSON.stringify([{ region: 'fixture', services: ['home_visit','recurring_home'] }]);
  config.RECURRING_VISITS = 'enforce';
  config.VISIT_DISPATCH = 'enforce';
  // Test process only. Place the simulated journey inside its departure window.
  backend('./services/dispatch').now = visit => +visit.start +
    (visit.state === 'verified' ? 0 : ['working','handover'].includes(visit.state) ? 5400000 : -900000);
}
Object.assign(process.env, config);
const travel = backend("./services/travel");
const routing = travel.routing;
travel.routing = endpoint => routing(endpoint, async () => Response.json(matrix()));
const server = backend("./app");
server.once("listening", () => process.send(server.address().port));
process.on("disconnect", () => process.exit());
