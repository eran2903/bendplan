import { parse } from "./imports.mjs";
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ source: parse(data.name, data.bytes, data.role) });
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
