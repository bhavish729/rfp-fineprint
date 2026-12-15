// Public address for the demo (<project>.pages.dev). Everything happens in the rfp-brief
// Worker; this only hands the request over.
export default { fetch: (request, env) => env.APP.fetch(request) }
