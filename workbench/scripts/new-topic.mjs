import { fileURLToPath } from "node:url";
import { createTopic } from "./topics.mjs";

const wb = fileURLToPath(new URL("../", import.meta.url));
const topic = createTopic(wb, process.argv.slice(2).join(" "));
console.log(topic.dir);
