const [major, minor] = process.versions.node.split(".").map(Number);

if (major < 24 || (major === 24 && minor < 9)) {
  console.error(
    `API tests need Node.js >= 24.9 so Jest can load Nest's ESM packages. Current: ${process.version}`,
  );
  process.exit(1);
}
