// HTML and RSC contain deployment-specific asset references. A browser must
// fetch them again after a deployment instead of reusing an old document.
export function preventStaleDocument(response: Response): Response {
  const contentType = response.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase();
  if (contentType !== 'text/html' && contentType !== 'text/x-component') return response;
  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'private, no-store');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
