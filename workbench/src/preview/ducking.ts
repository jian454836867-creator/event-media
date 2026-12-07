import type { ProjectData } from "../types";

const curves = new WeakMap<ProjectData, (frame: number) => number>();
const unity = () => 1;

/**
 * v2 sidechain compressor settings (threshold .02, ratio 3.5, attack 60 ms,
 * release 900 ms), evaluated on PCM frame peaks. Share this curve between
 * the Remotion Player and MP4 render. The curve reduces only the BGM.
 */
export function buildDuckingGain(project: ProjectData): (frame: number) => number {
  const cached = curves.get(project);
  if (cached) return cached;
  const visible = project.tracks.filter((track) => !track.hidden);
  const voice = visible.flatMap((track) => track.clips)
    .filter((clip) => clip.audioRole === "voiceover");
  if (!voice.length || !visible.some((track) => track.clips.some((clip) => clip.audioRole === "bgm"))) {
    curves.set(project, unity);
    return unity;
  }

  const fps = project.fps;
  const tailFrames = Math.ceil(fps * 4);
  const end = Math.max(...voice.map((clip) => clip.start + clip.duration)) + tailFrames;
  const peaks = new Float32Array(end);
  for (const clip of voice) {
    const levels = clip.voiceLevels?.length ? clip.voiceLevels : null;
    const volume = typeof clip.props.volume === "number" ? clip.props.volume : 1;
    for (let frame = 0; frame < clip.duration; frame++) {
      const sourceFrame = Math.floor(Math.round(clip.inOffset) + frame * clip.speed);
      // Fallback nominal voice envelope (0.35) when a voiceover clip was added manually without PCM levels.
      const sampleLevel = levels ? (levels[sourceFrame] ?? 0) : 0.35;
      peaks[clip.start + frame] += sampleLevel * volume;
    }
  }

  const attack = 1 - Math.exp(-1 / (fps * 0.06));
  const release = 1 - Math.exp(-1 / (fps * 0.9));
  let gain = 1;
  for (let frame = 0; frame < peaks.length; frame++) {
    const level = peaks[frame];
    const target = level > 0.02 ? Math.max(0.16, Math.pow(0.02 / level, 1 - 1 / 3.5)) : 1;
    gain += (target - gain) * (target < gain ? attack : release);
    peaks[frame] = gain;
  }
  const curve = (frame: number) => peaks[Math.floor(frame)] ?? 1;
  curves.set(project, curve);
  return curve;
}
