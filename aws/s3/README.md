# S3 bucket CORS

Bucket CORS lives here rather than only in the S3 console, so a setting the
reader silently depends on is reviewable and can be re-applied from scratch.

Apply:

    aws s3api put-bucket-cors --bucket vishwasampada-books \
      --cors-configuration file://aws/s3/books-cors.json

Read back:

    aws s3api get-bucket-cors --bucket vishwasampada-books

## Why `ExposeHeaders` matters

`books-cors.json` exists almost entirely for its `ExposeHeaders` entry.

The web reader (`web/src/components/BookReaderModal.jsx`) opens a book with
pdf.js configured for byte-range fetching — `disableAutoFetch` and
`disableStream` on, plus a `rangeChunkSize` — so that opening a book costs the
trailer and the first page's objects rather than the whole file.

pdf.js only takes that path if it can *see* that the server supports ranges.
S3 always answers a `Range` request correctly (`206 Partial Content` with
`Accept-Ranges: bytes` and `Content-Range`), but neither of those headers is
CORS-safelisted. On a cross-origin request — which every presigned book URL is,
since the bucket is not the site's own origin — the browser hides any header not
on the safelist unless the response names it in `Access-Control-Expose-Headers`.

Without that, pdf.js sees a response with no `Accept-Ranges`, concludes ranges
are unsupported, and downloads the entire PDF before it can draw page one. It
does not error; it is simply slow, in proportion to book size and distance from
the bucket. The bucket is in eu-north-1, so an Indian reader paid ~220 ms per
round trip on a download of the whole file.

`Content-Length` and `ETag` are exposed for the same class of reason: they are
what lets a client reason about the object without a second request.

## Not covered here

`vishwasampada-gallery` has no CORS configuration at all. That is fine as long
as its images and videos are only ever loaded by `<img>`/`<video>`, which do not
need CORS. It would need a rule here before anything reads those objects from
JavaScript (`fetch`, canvas pixel access, or a ranged media fetch driven by JS).
