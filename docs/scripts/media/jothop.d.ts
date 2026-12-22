/**
 * JotHop script API (0.4, 2026-12-16: first implementation in JotHop 1.x).
 *
 * Type definitions for the JavaScript step of JotHop actions (1.x, Pro). These declarations are the
 * single source of the reference docs: TypeDoc turns them into the script reference site, and editors
 * such as VS Code use them for completion when a user writes a script outside the app.
 *
 * How a script runs:
 * - The step's code is the body of an `async` function, so `await` and `return` work at the top level.
 * - Each run gets a fresh engine. Nothing survives between runs except notes and values passed
 *   between steps of the same action run ({@link Context.setValue}, the return value).
 * - Note changes are collected while the action runs and saved only when the whole action succeeds.
 *   If any step fails or is cancelled, no note changes are saved (PRD ACT-14).
 * - Effects that leave JotHop (clipboard write, opening a URL, sharing, HTTP requests) happen at once
 *   and cannot be taken back, like the built-in steps.
 *
 * @packageDocumentation
 */

// ---------------------------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------------------------

/** Where a note lives. Same three states as the inbox tabs (PRD INBOX-02). */
type DraftStatus = "inbox" | "archive" | "trash";

/**
 * A value that can cross between steps and between the script and JotHop.
 * Anything else (functions, class instances, `undefined` inside arrays) is rejected.
 */
type ScriptValue = string | number | boolean | null | ScriptValue[] | { [key: string]: ScriptValue };

/** Character range in a note: `start` is a 0-based UTF-16 index, as in JavaScript strings. */
interface TextRange {
    start: number;
    length: number;
}

// ---------------------------------------------------------------------------------------------
// Draft
// ---------------------------------------------------------------------------------------------

/** Fields to set on a note made with {@link Draft.create}. */
interface DraftInit {
    content?: string;
    tags?: string[];
    flagged?: boolean;
    /** Default `"inbox"`. */
    status?: DraftStatus;
}

/** Filter for {@link Draft.query}. Every field narrows the result; an empty query lists the inbox. */
interface DraftQuery {
    /**
     * Words to find. A note matches when every word appears as the start of a word in it, the same rule as
     * in-app search (PRD INBOX-05, STORE-05): `"meet"` finds "meeting", `"회의"` finds "회의는",
     * and words in the middle match too: `"역"` finds "서울역".
     */
    text?: string;
    /** Default `"inbox"`. `"all"` searches inbox and archive; the trash is searched only when named. */
    status?: DraftStatus | "all";
    /** Notes must have every tag listed. */
    tags?: string[];
    flagged?: boolean;
    /** Most recently modified first. Default 50, at most 500. */
    limit?: number;
}

/**
 * One note. The current note is the global {@link draft}; others come from {@link Draft.find},
 * {@link Draft.query} and {@link Draft.create}.
 *
 * Reading a property after changing it gives the new value. The change is saved when the action succeeds.
 *
 * @example
 * ```js
 * // Put a date line under the title and tag the note.
 * draft.insertLine(`Logged ${new Date().toISOString().slice(0, 10)}`, 2);
 * draft.addTag("log");
 * ```
 */
declare class Draft {
    private constructor();

    /** Stable id, the same on every synced device. A note from {@link Draft.create} gets its id at once. */
    readonly uuid: string;

    /** The whole text. Notes are plain text (PRD STORE-01). */
    content: string;

    /** First line, the same as the `[[title]]` tag. */
    readonly title: string;

    /** Everything after the first line, the same as the `[[body]]` tag. */
    readonly body: string;

    /** The text split into lines. `lines[0]` is line 1 in templates (`[[line|1]]`). */
    readonly lines: readonly string[];

    /** Tag names. Change them with {@link addTag} and {@link removeTag}. */
    readonly tags: readonly string[];

    flagged: boolean;

    /**
     * Moving the current note here wins over the action's "after run" setting (PRD EDIT-08):
     * if a script sets `draft.status`, JotHop does not move the note again when the action ends.
     */
    status: DraftStatus;

    readonly createdAt: Date;

    /** Time of the last saved change. Does not move while the script runs. */
    readonly modifiedAt: Date;

    /** True for a note made with {@link Draft.create} in this run and not saved yet. */
    readonly isNew: boolean;

    /** Adds text at the end. `separator` goes between the old text and the new one when both are non-empty. Default `"\n"`. */
    append(text: string, separator?: string): void;

    /** Adds text at the start. `separator` default `"\n"`. */
    prepend(text: string, separator?: string): void;

    /**
     * Inserts `text` as a new line before line `lineNumber` (counted from 1, like `[[line|n]]`).
     * A number past the last line appends.
     */
    insertLine(text: string, lineNumber: number): void;

    addTag(tag: string): void;
    removeTag(tag: string): void;
    hasTag(tag: string): boolean;

    /**
     * Renders a JotHop template against this note, with the same tags as template steps
     * (`[[title]]`, `[[line|2]]`, `[[date|yyyy-MM-dd]]`, `{{ }}` ...) plus `[[var|name]]` values set by
     * {@link Context.setValue}. Unknown tags become an empty string.
     */
    processTemplate(template: string): Promise<string>;

    /** Plain object for `JSON.stringify` and for passing to the next step. */
    toJSON(): {
        uuid: string;
        content: string;
        tags: string[];
        flagged: boolean;
        status: DraftStatus;
        createdAt: string;
        modifiedAt: string;
    };

    /** The note with this id, or `null`. Notes in the trash are found too. */
    static find(uuid: string): Promise<Draft | null>;

    /**
     * Notes matching the filter, most recently modified first.
     *
     * @example
     * ```js
     * const meetings = await Draft.query({ text: "meeting", tags: ["work"], limit: 10 });
     * ```
     */
    static query(filter?: DraftQuery): Promise<Draft[]>;

    /**
     * A new note. It is saved when the action succeeds; set fields before or after this call.
     * At most 100 new notes per run.
     */
    static create(init?: DraftInit): Draft;

    /** Every tag used by a note in the inbox or archive, sorted. */
    static allTags(): Promise<string[]>;
}

/** The note the action runs on. */
declare const draft: Draft;

// ---------------------------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------------------------

/**
 * The editor's view of the current note: its selection and cursor at the moment the action started.
 * The text is the same as `draft.content`; changing one changes the other.
 *
 * When an action runs without the editor on screen (for example from a future widget), the selection is
 * empty and the cursor is at the end of the note.
 *
 * Selection changes are shown when the action succeeds, together with the saved text.
 */
interface Editor {
    /** True when the editor was on screen when the action started. */
    readonly isVisible: boolean;

    /** Same as `draft.content`. */
    getText(): string;
    /** Same as setting `draft.content`. The selection moves to the end. */
    setText(text: string): void;

    /** The selected text, `""` when nothing is selected. Same as the `[[selection]]` tag. */
    getSelectedText(): string;
    /** Replaces the selection (or inserts at the cursor) and selects the new text. */
    setSelectedText(text: string): void;

    getSelectedRange(): TextRange;
    /** Values outside the text are clamped. A `length` of 0 places the cursor. */
    setSelectedRange(start: number, length?: number): void;

    /** The range of the whole lines the selection touches, without the last line break. */
    getSelectedLineRange(): TextRange;

    /**
     * Opens another note in the editor when the action ends, instead of the current one.
     * Use it after creating or splitting off a note.
     */
    openAfterRun(note: Draft): void;
}

declare const editor: Editor;

// ---------------------------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------------------------

type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD";

interface HttpRequest {
    /** An `https://` URL whose host the step declares in its allowed hosts. */
    url: string;
    /** Default `"GET"`. */
    method?: HttpMethod;
    headers?: Record<string, string>;
    /** Added to the URL's query string, URL-encoded. */
    query?: Record<string, string | number | boolean>;
    /** Sent as JSON with `Content-Type: application/json`. Use only one of `json`, `form`, `text`. */
    json?: ScriptValue;
    /** Sent as `application/x-www-form-urlencoded`. */
    form?: Record<string, string>;
    /** Sent as is. Set `Content-Type` in `headers` if the server needs one. */
    text?: string;
    /**
     * Identifier of a {@link Credential}. JotHop adds its secret to the request as the credential says
     * (bearer token, header, query parameter or basic auth); the script never sees the secret.
     * The request is refused if the URL's host is not the credential's host, or if the step does not declare
     * a key with this identifier.
     */
    credential?: string;
    /** Default 30000, at most 60000, and never longer than the time left in the run. */
    timeoutMs?: number;
}

interface HttpResponse {
    /** HTTP status. A 4xx or 5xx status does not throw; check {@link ok}. */
    readonly status: number;
    /** True for 2xx. */
    readonly ok: boolean;
    /** Header names in lower case. Repeated headers are joined with `", "`. */
    readonly headers: Readonly<Record<string, string>>;
    /** The final URL after redirects. */
    readonly url: string;
    /** The body as UTF-8 text. Bodies over 5 MB fail with `TOO_LARGE`. */
    readonly text: string;
    /** Parses {@link text} as JSON. Throws a `SyntaxError` if it is not JSON. */
    json<T = any>(): T;
}

/** Why a request did not get a response. */
type HttpErrorCode =
    /** The host is not in the step's allowed hosts, or a redirect left them. */
    | "BLOCKED_HOST"
    /** Not `https://`, or the URL could not be read. */
    | "BAD_URL"
    /** `credential` is not set up, not listed by the step, or belongs to another host. */
    | "BAD_CREDENTIAL"
    | "TIMEOUT"
    /** No connection, DNS failure, TLS failure. */
    | "NETWORK"
    | "TOO_LARGE"
    /** More than 20 requests in one run. */
    | "LIMIT";

/** Thrown (as a rejected promise) when a request gets no response. */
declare class HttpError extends Error {
    private constructor();
    readonly code: HttpErrorCode;
}

/**
 * HTTP requests to hosts the step declares. Each host is shown to the user before the action can run
 * (PRD 7). Cookies are not kept between requests.
 *
 * @example
 * ```js
 * const res = await http.request({
 *   url: "https://api.todoist.com/api/v1/tasks",
 *   method: "POST",
 *   credential: "todoist", // see Credential
 *   json: { content: draft.title, description: draft.body },
 * });
 * if (!res.ok) context.fail(`Todoist answered ${res.status}`);
 * ```
 */
interface Http {
    request(request: HttpRequest): Promise<HttpResponse>;
    /** `request({ url, method: "GET", ...options })`. */
    get(url: string, options?: Omit<HttpRequest, "url" | "method">): Promise<HttpResponse>;
    /** `request({ url, method: "POST", json, ...options })`. */
    post(url: string, json: ScriptValue, options?: Omit<HttpRequest, "url" | "method" | "json">): Promise<HttpResponse>;
}

declare const http: Http;

// ---------------------------------------------------------------------------------------------
// Credential
// ---------------------------------------------------------------------------------------------

/**
 * How {@link Http.request} attaches a credential's secret. Field names refer to fields added with
 * {@link Credential.addSecretField} (or {@link Credential.addTextField} for a user name).
 */
type CredentialAuth =
    /** `Authorization: Bearer <secret>`. */
    | { type: "bearer"; secret: string }
    /** `<name>: <prefix><secret>`, such as `X-Api-Key`. */
    | { type: "header"; name: string; secret: string; prefix?: string }
    /** Added to the query string as `<name>=<secret>`. */
    | { type: "query"; name: string; secret: string }
    /** `Authorization: Basic base64(<username>:<password>)`. */
    | { type: "basic"; username: string; password: string }
    /**
     * Part of the address, as in webhooks: write `{key}` in the URL right after `prefix`, the start of the path, such
     * as `https://discord.com/api/webhooks/{key}?wait=true` with the prefix `"/api/webhooks/"`. Such a request follows no redirects.
     */
    | { type: "path"; prefix: string; secret: string };

interface CredentialOptions {
    /** Shown to the user when asked for the values, such as "Todoist API token". */
    description?: string;
    /**
     * The only host requests may carry this credential to, such as `"api.todoist.com"`. It must also be in
     * the step's allowed hosts. Stored with the values the first time they are saved; a script that later
     * creates the same identifier with another host gets `BAD_CREDENTIAL` on every request.
     */
    host: string;
    auth: CredentialAuth;
}

/**
 * A secret the user types once, such as an API key, kept encrypted on this device and used by
 * {@link Http.request} through its identifier.
 *
 * Unlike Drafts, a script cannot read secret fields: they reach only the credential's own host, so a shared
 * action cannot send them anywhere else. Text fields (a user name, a workspace id) can be read.
 *
 * The step declares each key it uses (identifier, host, how it is attached, fields) next to its allowed hosts, so
 * the user sees them before the action can run. A missing key is asked for before the action's first step.
 * `Credential.create` must describe a declared key the same way (identifier, host, auth); anything else fails with
 * `BAD_CREDENTIAL`.
 *
 * Credentials are not synced; each device asks once. The user can see and forget them in
 * Settings > Services, where they can also be added without a script.
 *
 * @example
 * ```js
 * const todoist = Credential.create("todoist", {
 *   description: "Todoist API token (Settings > Integrations > Developer)",
 *   host: "api.todoist.com",
 *   auth: { type: "bearer", secret: "token" },
 * }).addSecretField("token", "API token");
 *
 * if (!(await todoist.authorize())) context.cancel();
 * const res = await http.post("https://api.todoist.com/api/v1/tasks",
 *   { content: draft.title }, { credential: "todoist" });
 * ```
 */
declare class Credential {
    private constructor();

    /**
     * Describes a credential. It must match a key the step declares (same identifier, host and auth).
     * Nothing is stored by this call.
     */
    static create(identifier: string, options: CredentialOptions): Credential;

    readonly identifier: string;
    readonly host: string;

    /** Adds a field whose value the script may read with {@link getValue}. */
    addTextField(key: string, label: string): this;

    /** Adds a masked field. Its value is used only by HTTP requests and cannot be read by scripts. */
    addSecretField(key: string, label: string): this;

    /** True when every field has a stored value. Does not ask the user. */
    isSet(): Promise<boolean>;

    /**
     * Asks the user for the values if any are missing, then stores them. Resolves `false` when the user
     * cancels. Declared keys are already asked for before the action starts, so this asks only after
     * {@link forget}. Waiting for the user does not count toward the run's time limit.
     */
    authorize(): Promise<boolean>;

    /** The stored value of a text field, or `null`. Throws for a secret field. */
    getValue(key: string): Promise<string | null>;

    /** Deletes the stored values, the same as Forget in Settings > Services. */
    forget(): Promise<void>;
}

// ---------------------------------------------------------------------------------------------
// Service wrappers
// ---------------------------------------------------------------------------------------------

/**
 * Request to a service's API through its wrapper. Like {@link HttpRequest}, but `path` is relative to the
 * service's API base URL and sign-in is added by JotHop.
 *
 */
interface ServiceRequest {
    /** Path under the service's base URL, such as `"/tasks"`. A full URL on the service's own host also works. */
    path: string;
    method?: HttpMethod;
    headers?: Record<string, string>;
    query?: Record<string, string | number | boolean>;
    json?: ScriptValue;
    form?: Record<string, string>;
    timeoutMs?: number;
}

/**
 * What every service wrapper has. JotHop signs the user in with OAuth, keeps and refreshes the tokens, and
 * adds them to each request; the script picks an account and calls the API.
 *
 * Convenience functions resolve `undefined` on failure and set {@link lastError}, so a script can check the
 * result without `try`. {@link request} behaves like {@link Http.request}.
 *
 */
interface ServiceClient {
    /** Service id, such as `"todoist"`. */
    readonly service: string;
    /** Account name given to `create`; `"default"` when none was given. One sign-in per account. */
    readonly account: string;
    /** Message of the last failed call, `undefined` after a successful one. */
    readonly lastError: string | undefined;
    /** Response of the last call made through this object. */
    readonly lastResponse: HttpResponse | undefined;

    /** True when the account is signed in. Does not ask the user. */
    isAuthorized(): Promise<boolean>;
    /** Opens the service's sign-in page if needed. Resolves `false` when the user cancels. */
    authorize(): Promise<boolean>;
    /** Signs the account out and deletes its tokens on this device. */
    forget(): Promise<void>;

    /** Any API call; the wrapper only adds sign-in. Rejects with {@link HttpError} when no response comes. */
    request(request: ServiceRequest): Promise<HttpResponse>;
}

/**
 * Todoist wrapper, the first planned one. Shows how a wrapper adds functions that match API endpoints on top
 * of {@link ServiceClient}. Function list and shapes follow the Todoist API when it is built.
 *
 * @example
 * ```js
 * const todoist = Todoist.create();
 * const task = await todoist.quickAdd(draft.title);
 * if (!task) context.fail(todoist.lastError);
 * ```
 */
declare class Todoist implements ServiceClient {
    private constructor();
    static create(account?: string): Todoist;

    readonly service: string;
    readonly account: string;
    readonly lastError: string | undefined;
    readonly lastResponse: HttpResponse | undefined;
    isAuthorized(): Promise<boolean>;
    authorize(): Promise<boolean>;
    forget(): Promise<void>;
    request(request: ServiceRequest): Promise<HttpResponse>;

    /** Adds a task from natural-language text, such as "Call Mina tomorrow 3pm #Work". */
    quickAdd(text: string): Promise<{ id: string; content: string } | undefined>;
    createTask(task: { content: string; description?: string; project_id?: string; due_string?: string }): Promise<{ id: string } | undefined>;
    getProjects(): Promise<Array<{ id: string; name: string }> | undefined>;
}

// ---------------------------------------------------------------------------------------------
// App
// ---------------------------------------------------------------------------------------------

interface Clipboard {
    /**
     * The clipboard text, `""` when it holds none. Android may show a "pasted" notice.
     * Works only while JotHop is in front.
     */
    read(): Promise<string>;
    /** Replaces the clipboard text at once. */
    write(text: string): Promise<void>;
}

interface OpenOptions {
    /** Only this app may handle it (like the ACT-10 presets). Fails with `APP_MISSING` if it is not installed. */
    targetPackage?: string;
}

interface InputOptions {
    title: string;
    message?: string;
    /** Text already in the field. */
    initial?: string;
    placeholder?: string;
    multiline?: boolean;
}

interface ChooseOptions {
    title: string;
    message?: string;
    items: string[];
}

/**
 * JotHop itself and the phone: clipboard, other apps, dialogs.
 *
 * Dialogs wait for the user. Waiting does not count toward the run's time limit.
 */
interface App {
    /** App version name, such as `"1.2.0"`. */
    readonly version: string;
    readonly platform: "android" | "ios" | "desktop";
    /** BCP 47 tag of the app language, such as `"en"` or `"ko"` (PRD NFR-11). */
    readonly locale: string;
    readonly isPro: boolean;

    readonly clipboard: Clipboard;

    /**
     * Opens a URL in the app that handles it. `https://` is added when the URL has no scheme, as in the
     * Open URL step. Counts as handing off to another app (PRD ACT-14).
     * Rejects with a {@link StepFailure} (`APP_MISSING`, `NO_APP_FOR_ACTION`) when nothing opens it.
     */
    openUrl(url: string, options?: OpenOptions): Promise<void>;

    /**
     * Opens the share sheet, or the named app, with the text. Counts as handing off to another app.
     * If the user closes the share sheet without picking an app, the action stops as if cancelled (PRD ACT-17).
     */
    share(text: string, options?: OpenOptions): Promise<void>;

    /** A short message shown after the action ends (a snackbar in the editor, a toast elsewhere). */
    showMessage(text: string): void;

    /** Shows a message with an OK button. */
    alert(title: string, message?: string): Promise<void>;

    /** Shows a question with two buttons. Resolves `true` for OK. */
    confirm(title: string, message?: string, labels?: { ok?: string; cancel?: string }): Promise<boolean>;

    /** Asks for text. Resolves `null` when the user cancels. */
    input(options: InputOptions): Promise<string | null>;

    /** Asks the user to pick one item. Resolves its index, or `null` when the user cancels. */
    choose(options: ChooseOptions): Promise<number | null>;

    /** Shows a form with several fields. Resolves an object `{ id: value }`, or `null` when the user cancels. */
    form(options: FormOptions): Promise<{ [key: string]: string } | null>;

    /**
     * Runs another action in the same run, on the current note or on `options.draft`.
     *
     * The called action's name must be listed in the script step's `actions` (PRD SCRIPT-13). It runs at most 3
     * levels deep and shares the run's time and HTTP request limits. An action that is already running cannot be
     * called again ({@link RunActionResult.error} is `"ACTION_LOOP"`). Notes the called action changed are saved
     * together with this action when the whole action succeeds. A split step cannot be called.
     *
     * Resolves with `{ ok: true }` on success. A failed or cancelled called action resolves with `ok: false` and an
     * error code; it does not reject the promise. An action that is not listed in `actions` rejects with a
     * {@link StepFailure} (`BAD_ACTION`).
     *
     * A called imported action that the user has not confirmed yet asks for confirmation first.
     */
    runAction(name: string, options?: RunActionOptions): Promise<RunActionResult>;
}

interface RunActionOptions {
    /** The note the called action runs on. Defaults to the current note. */
    draft?: Draft | string;
}

/** Why {@link App.runAction} did not succeed. */
type RunActionError =
    | "ACTION_NOT_FOUND"
    | "ACTION_LOOP"
    | "ACTION_DEPTH"
    | "ACTION_LOCKED"
    | "ACTION_NOT_CONFIRMED"
    | "ACTION_UNSUPPORTED"
    | "ACTION_CANCELLED"
    | "ACTION_NOTHING_TO_DO"
    | "ACTION_FAILED";

interface RunActionResult {
    ok: boolean;
    error?: RunActionError;
    /** The failure detail, when the called action failed. */
    message?: string;
}

interface FormField {
    id: string;
    label: string;
    type?: "text" | "multiline" | "boolean" | "choice";
    initial?: string;
    items?: string[];
}

interface FormOptions {
    title: string;
    message?: string;
    fields: FormField[];
}

declare const app: App;

// ---------------------------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------------------------

/** Why another app could not be opened. Same reasons as the built-in steps. */
type StepFailureCode = "APP_MISSING" | "NO_APP_FOR_ACTION" | "LAUNCH_FAILED" | "BAD_ACTION";

/** Thrown (as a rejected promise) by {@link App.openUrl} and {@link App.share}. */
declare class StepFailure extends Error {
    private constructor();
    readonly code: StepFailureCode;
}

/**
 * The running action: values passed between steps, and stopping the action.
 *
 * @example
 * ```js
 * // Step 1 (script): pick a project, pass it on.
 * const i = await app.choose({ title: "Project", items: ["Home", "Work"] });
 * if (i === null) context.cancel();
 * context.setValue("project", ["Home", "Work"][i]);
 *
 * // Step 2 (Open URL template): myapp://add?project={{[[var|project]]}}
 * ```
 */
interface Context {
    readonly action: { readonly id: string; readonly name: string };

    /** This step's position, counted from 0, and the number of steps in the action. */
    readonly stepIndex: number;
    readonly stepCount: number;

    /**
     * What the previous script step returned with `return`, or `undefined` when the previous step was not a
     * script or returned nothing.
     */
    readonly input: ScriptValue | undefined;

    /**
     * Sets a value later steps can use: `[[var|name]]` in templates, {@link getValue} in scripts.
     * Names are letters, digits, `_` and `-`. Values are turned into text for templates
     * (numbers and booleans as written in JavaScript, others as JSON). At most 100 KB per value.
     */
    setValue(name: string, value: ScriptValue): void;

    /** A value set by this or an earlier step in this run, or `undefined`. */
    getValue(name: string): ScriptValue | undefined;

    /**
     * Stops the action now without an error message. Later steps do not run and no note changes are saved.
     * Unlike Drafts, the script stops at this call.
     */
    cancel(message?: string): never;

    /**
     * Stops the action now and shows `message` as an error. Later steps do not run and no note changes are
     * saved; the note stays where it was (PRD ACT-14).
     */
    fail(message?: string): never;

    /** Waits. Counts toward the run's time limit. */
    delay(ms: number): Promise<void>;

    /** Limits for this run, for scripts that want to stay inside them. */
    readonly limits: {
        readonly timeMs: number;
        readonly memoryBytes: number;
        readonly httpRequests: number;
    };
}

declare const context: Context;

// ---------------------------------------------------------------------------------------------
// Console
// ---------------------------------------------------------------------------------------------

/**
 * Lines written here appear in the action editor's test run and in the action's last-run log on this device.
 * They are never synced or sent anywhere. At most 1,000 lines per run are kept.
 */
interface Console {
    log(...values: unknown[]): void;
    info(...values: unknown[]): void;
    warn(...values: unknown[]): void;
    error(...values: unknown[]): void;
}

declare const console: Console;

// ---------------------------------------------------------------------------------------------
// Encoding and crypto (SCRIPT-11)
// ---------------------------------------------------------------------------------------------

/** SHA-256 and HMAC helpers. `sha256`/`hmacSha256` return lowercase hex strings. */
interface Crypto {
    sha256(text: string): string;
    hmacSha256(key: string, text: string): string;
    randomUUID(): string;
}

declare const crypto: Crypto;

declare function btoa(data: string): string;
declare function atob(data: string): string;

interface TextEncoder {
    encode(input?: string): Uint8Array;
}
declare const TextEncoder: { new (label?: string): TextEncoder };

interface TextDecoder {
    decode(input?: Uint8Array | ArrayBuffer, options?: { stream?: boolean }): string;
}
declare const TextDecoder: { new (label?: string, options?: { fatal?: boolean; ignoreBOM?: boolean }): TextDecoder };
