// Copyright 2018-Present Philip J. Guinchard
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//    http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

/**
 * Convert a `file://` URI to a plain filesystem path the native file layer can
 * open. Crucially, percent-decodes the path: pickers return the local copy's URI
 * encoded (a filename like "Jay Kwon.hdc" comes back as ".../Jay%20Kwon.hdc"),
 * and reading that literal path fails with ENOENT.
 */
export function filePathFromUri(uri: string): string {
    const withoutScheme = uri.replace(/^file:\/\//, '');

    try {
        return decodeURIComponent(withoutScheme);
    } catch {
        // Malformed %-sequence: better to try the raw path than to throw.
        return withoutScheme;
    }
}

/**
 * The file name at the end of a URI, percent-decoded, or null if there isn't one. Used when a
 * picker reports no display name: `content://` URIs on Android often end in an opaque id rather
 * than a name, but that is still better than a constant, and on iOS the segment is the name.
 */
export function nameFromUri(uri: string): string | null {
    const segment =
        uri
            .replace(/[?#].*$/, '')
            .replace(/\/+$/, '')
            .split('/')
            .pop() ?? '';
    let name = segment;
    try {
        name = decodeURIComponent(segment);
    } catch {
        // Malformed %-sequence: keep it raw.
    }

    return name.trim() === '' || /^[a-z][a-z0-9+.-]*:$/i.test(name) ? null : name;
}
