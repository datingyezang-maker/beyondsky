export function createGpuTimer(gl) {
  const extension = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  if (!extension) return null;
  const query = gl.createQuery();
  if (!query) return null;
  let pending = false, sampling = false, nextSample = 0, value;
  return {
    begin(now) {
      if (pending && gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) {
        value = gl.getParameter(extension.GPU_DISJOINT_EXT) ? undefined : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
        pending = false;
      }
      if (pending || now < nextSample) return;
      gl.beginQuery(extension.TIME_ELAPSED_EXT, query);
      sampling = true;
      nextSample = now + 250;
    },
    end() {
      if (sampling) {
        gl.endQuery(extension.TIME_ELAPSED_EXT);
        pending = true;
        sampling = false;
      }
      return value;
    },
    dispose() { gl.deleteQuery(query); }
  };
}
