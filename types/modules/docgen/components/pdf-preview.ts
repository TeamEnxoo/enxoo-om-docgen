/**
 * PDF preview helpers shared by the record generate dialog (spec 1) and the template
 * designer's PDF view (spec 2, REQ-009). `GenerateDocumentButton.tsx` re-exports the
 * open parameters, so its public surface is unchanged.
 */
/**
 * PDF open parameters for the browser's built-in viewer (owner, 2026-11-13): no toolbar,
 * no thumbnails pane, fit to width. Chrome and Edge honour all of them; Firefox ignores
 * `toolbar` and keeps its own bar. Download stays available through the dialog's button.
 */
export const PDF_PREVIEW_OPEN_PARAMETERS = '#toolbar=0&navpanes=0&pagemode=none&view=FitH&zoom=page-width';
/**
 * The designer's PDF view (owner review 2026-11-13): the page at actual size (100 %), the
 * same scale as the HTML "Page" view, so switching between them keeps the page size.
 */
export const PDF_ACTUAL_SIZE_OPEN_PARAMETERS = '#toolbar=0&navpanes=0&pagemode=none&zoom=100';
/**
 * The response bytes always typed as PDF, whatever the response headers say: a preview
 * frames this blob with the app's origin, so it must never be interpreted as HTML.
 */
export async function pdfBlobOf(response: Response): Promise<Blob> {
    return new Blob([await response.arrayBuffer()], { type: 'application/pdf' });
}
