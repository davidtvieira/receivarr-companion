// /rec/...: Dispatcharr's recordings (DVR) as the signed-in viewer, so Dispatcharr's own rules apply (RECORDINGS=false
// turns the whole thing off). Each viewer sees the recordings they started, admins all; the limits are the companion's.
//   GET  /rec/list   GET /rec/storage {used, limit}   POST /rec/schedule {channelId,start,end,from?,title,description}
//   GET  /rec/series   POST /rec/series {channelId,title}   DELETE /rec/series?tvg_id&title&epg_source_id
//   POST /rec/:id/stop   DELETE /rec/:id   GET /rec/:id/file (the original; ?download=1 to save it)
// (The MP4 copy a browser plays is made by the web app's own server.)
const { config } = require('../../config');
const dvr = require('./dvr');
const { file } = require('./file');
const { withDvr, managing, ownRecording, fromOldApps, NOT_MAKING } = require('./guards');
const series = require('./series');

// A fixed path goes before /rec/:id, which would take it.
module.exports = {
  routes: !config.recordings.enabled ? [] : [
    ['GET', '/rec/list', withDvr(dvr.list)],
    ['GET', '/rec/storage', withDvr(dvr.storageInfo)],
    ['POST', '/rec/schedule', withDvr(managing(NOT_MAKING, dvr.schedule))],
    ['GET', '/rec/series', withDvr(series.list)],
    ['POST', '/rec/series', withDvr(managing(NOT_MAKING, series.add))],
    ['DELETE', '/rec/series', withDvr(managing(NOT_MAKING, series.remove))],
    ['POST', '/rec/:id/stop', withDvr(ownRecording(managing('Not allowed', dvr.stop)))],
    ['DELETE', '/rec/:id', withDvr(ownRecording(managing('Not allowed', dvr.remove)))],
    ['GET', '/rec/:id/file', fromOldApps(withDvr(ownRecording(file)))],
  ],
};
