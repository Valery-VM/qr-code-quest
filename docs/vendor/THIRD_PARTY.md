# Third-party libraries

The web page in this folder runs entirely in the browser and bundles the
following libraries locally (no CDN, so the page also works offline). Full
license texts are in `licenses/`.

| Library | Version | Used for | License | Home |
|---|---|---|---|---|
| qrcode-generator | 1.4.4 | building the QR matrices | MIT | <https://github.com/kazuhikoarase/qrcode-generator> |
| pdf-lib | 1.17.1 | writing the printable PDF | MIT | <https://github.com/Hopding/pdf-lib> |
| jsQR | 1.4.0 | the in-page self-check (decoding) | Apache-2.0 | <https://github.com/cozmo/jsQR> |
| fflate | 0.8.2 | packing the PNGs into a ZIP | MIT | <https://github.com/101arrowz/fflate> |

`core.js`, `render.js`, `app.js`, `index.html` and `style.css` are part of this
project and are covered by the repository's own license (MIT, see the top-level
`LICENSE`).
