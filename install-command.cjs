// The command behind Fleet's Update button. In T3 Code it is the documented one.
// A fork's settings ride along, so its updates land in the fork again.
const os = require("node:os"), path = require("node:path");

const quote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
module.exports = function installCommand(plain, env = process.env, home = os.homedir()) {
  const usual = { T3_APP: "/Applications/T3 Code (Beta).app", T3_HOME: path.join(home, ".t3"), T3_SIGNATURE: "" };
  const extra = Object.keys(usual).filter((k) => env[k] && env[k] !== usual[k]).map((k) => k + "=" + quote(env[k]) + " ");
  return extra.length ? plain.replace(/\| sh$/, () => "| " + extra.join("") + "sh") : plain;
};
