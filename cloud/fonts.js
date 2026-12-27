import { copyFileSync } from "node:fs";
for (const [folder, file, name] of [
  ["@fontsource-variable/manrope", "manrope-latin-wght-normal", "sans"],
  ["@fontsource/ibm-plex-mono", "ibm-plex-mono-latin-500-normal", "mono"],
]) {
  const root = "node_modules/" + folder;
  copyFileSync(root + "/files/" + file + ".woff2", "public/" + name + ".woff2");
  copyFileSync(root + "/LICENSE", "public/" + name + "-license.txt");
}
