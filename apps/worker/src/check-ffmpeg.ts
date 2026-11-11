/* eslint-disable no-console -- CLI script */
import { loadConfig } from "@ards/config";
import { checkFfmpeg } from "./ffmpeg.ts";

const config = loadConfig();
const caps = await checkFfmpeg(config.FFMPEG_PATH);
console.log(JSON.stringify(caps, null, 2));
process.exit(caps.ok ? 0 : 1);
