# Creator image handoff (v0.3.38)

The native Lorebook and chatbot editor share `AvatarCreate`. A saved form before and after manual upload shows the native `Image-Wrapper` containing an image with `data-loaded="true"`. The image picker alone is not evidence of upload completion.

On explicit picture selection the shared content helper validates the type/size, binds the native input and installs a FileList. The native upload button observed in the captured site bundle clears the input, installs a DOM onchange callback and invokes that input’s click method. A one-shot page-world resource preserves the File, temporarily suppresses only the matched input’s click, invokes the native Upload button, restores the original click property immediately, confirms the new handler, restores the FileList and dispatches one native change event. It never calls React internals or an undocumented upload endpoint. A claimed handoff is never automatically repeated. No form submission, credentials, additional host permissions, request interception or external service is introduced. The helper observes a newly loaded native preview or crop UI and labels an unconfirmed result accurately. Ordinary native Upload interactions remain untouched outside this explicit synchronous handoff. The default URL shown in the prompt identifies the bundled placeholder; empty submission resolves to that same local image without making a remote default-image request.

The automatic private Lorebook flow retains the existing signed upload and owner checks. If the new saved cover reference is not confirmed, the job retains its destination and pauses entry import, with explicit recovery after the cover is saved.

## Android packaging

The new web-accessible resource is `content/creation-cover-main.js`. Include it in the shared runtime update bundle and allow its existing extension/app-local resource resolver to load it on the actual editor page. No new native permissions or bridge APIs are required. When page-resource loading fails before dispatch, the content runtime uses one ordinary change event only if the existing native DOM handler is already installed; otherwise it fails safely. Native manual image selection must remain usable. Verify the actual WebView path on a physical device.

## Verification boundaries

Chrome and Firefox full packages and mocked page-world handoff tests are checked locally. The captured native JavaScript confirms lazy handler initialization and input reset, and a captured successful save-image request contains the exact bundled placeholder bytes. The revised handoff itself still requires authenticated editor and Android device verification. The inspector recording from Dec 29 captured one successful native save-image response on each create route; it does not identify the initiating click or certify the QoL handoff.
