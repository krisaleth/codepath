import { queueExistingVideoEncodes } from '../modules/instructor/lesson-hls.js';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--apply')) {
  console.error('Usage: encode-lesson-videos.js [--apply]');
  process.exitCode = 1;
} else {
  const apply = args[0] === '--apply';
  try {
    const result = await queueExistingVideoEncodes(apply);
    console.log(apply ? 'HLS encoding queue' : 'HLS encoding dry run', result);
  } catch (error) {
    console.error(error instanceof Error ? error.message : 'HLS queue unavailable');
    process.exitCode = 1;
  }
}
