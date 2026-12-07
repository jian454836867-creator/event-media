import os from 'node:os';
import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('jpeg');
Config.setOverwriteOutput(true);
Config.setChromiumOpenGlRenderer('angle');
const cores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
Config.setConcurrency(process.env.CI ? '100%' : Math.min(4, Math.max(1, cores)));
