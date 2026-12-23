export class ApiError extends Error {
  constructor(status, data) {
    super(data?.error ?? 'Something broke on our side. Try again in a minute.');
    this.status = status;
    this.fields = data?.fields ?? {};
    this.data = data;
  }
}

export async function api(path, { method = 'GET', body } = {}) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && !isForm ? { 'content-type': 'application/json' } : undefined,
      body: body && !isForm ? JSON.stringify(body) : body,
    });
  } catch {
    throw new ApiError(0, { error: "Can't reach the site. Check your connection and try again." });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data);
  return data;
}

export const post = (path, body = {}) => api(path, { method: 'POST', body });
export const patch = (path, body) => api(path, { method: 'PATCH', body });
export const put = (path) => api(path, { method: 'PUT' });
export const del = (path, body) => api(path, { method: 'DELETE', body });
