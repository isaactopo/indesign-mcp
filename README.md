# Adobe InDesign MCP

Control a local Adobe InDesign installation from ChatGPT, Claude, OpenCode or another MCP client. Includes 46 tools, a discoverable API guide, a workflow prompt, stdio transport and authenticated Streamable HTTP.

The server exposes the installed **ExtendScript object model** through reflection, generic property access, arbitrary method calls and script execution. `indesign_run_script_file` also executes native UXP `.idjs` scripts on versions that support them, plus AppleScript on macOS and VBScript on Windows. This covers scriptable functionality without maintaining thousands of version-specific tool wrappers. UI-only commands, Adobe cloud APIs and undocumented plugin behavior are subject to what Adobe exposes; there is no claim that every feature in the graphical interface has a scripting API.

## Requirements

- Node.js 22 or later.
- Adobe InDesign desktop installed and licensed on the same Mac or Windows computer as this server.
- A logged-in desktop session; InDesign must be able to run without a modal dialog blocking it.
- macOS automation permission for the application launching the server. Allow the macOS prompt, or check System Settings → Privacy & Security → Automation. Launch InDesign once to complete its first-run setup.

macOS uses AppleScript to execute JavaScript in InDesign. Windows uses PowerShell and InDesign COM automation. Linux does not run the desktop bridge. This is a desktop integration, not Adobe InDesign Server.

## Start locally

```sh
npm ci
node src/cli.js --doctor
```

The doctor prints the live application version and open document count. To select a specific Mac installation:

```sh
INDESIGN_APP='Adobe InDesign 2027' node src/cli.js --doctor
```

On Windows, `INDESIGN_APP` can select a registered COM ProgID, default `InDesign.Application`. Use the installed InDesign version's registered ProgID when several versions coexist.

No plugin installation inside InDesign is needed. Run `npm start` for stdio; the client normally starts and stops that process itself. Protocol messages are the only output on stdout; diagnostics use stderr. Commands with `--doctor`, `--config` and `--help` intentionally print human-readable output and are not MCP transports.

## Claude

Run `node src/cli.js --config` to generate configuration with this machine's absolute Node and script paths. Templates with placeholder paths are in `examples/`.

Merge the `mcpServers.indesign` entry from [examples/claude-desktop.json](examples/claude-desktop.json) into Claude Desktop's configuration. Preserve existing servers and other settings:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`

Restart Claude Desktop, then ask it to run `indesign_status`. For Claude Code, run this command with your actual absolute paths:

```sh
claude mcp add --transport stdio indesign -- /absolute/path/to/node /absolute/path/to/InDesign/src/cli.js
```

Claude web uses the remote OAuth endpoint described below. Add `https://YOUR-HOST/mcp` as a custom connector and authorize it in the browser. Availability depends on the client's account and organization settings.

## OpenCode

OpenCode 2 uses `mcp.servers`. Merge [examples/opencode.json](examples/opencode.json) into your project `opencode.json` or `~/.config/opencode/opencode.json`. The project also includes an `opencode.json` so opening this checkout can discover the server immediately.

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "servers": {
      "indesign": {
        "type": "local",
        "command": ["/absolute/path/to/node", "/absolute/path/to/InDesign/src/cli.js"],
        "timeout": { "execution": 180000 }
      }
    }
  }
}
```

Check with `opencode mcp list` or `/mcps`. Regenerate paths with `--config` if you move the checkout or upgrade a version-specific Node installation. OpenCode 1 used server names directly under `mcp`, `enabled:true` and a numeric timeout; use your version's schema when adapting an older installation.

OpenCode can also use the remote server:

```json
{"mcp":{"servers":{"indesign":{"type":"remote","url":"https://YOUR-HOST/mcp"}}}}
```

Then run `opencode mcp auth indesign` and enter the server owner password on this server's authorization page.

## ChatGPT and remote clients

ChatGPT connects to a remote MCP URL rather than spawning the local stdio process. The server includes single-owner OAuth with dynamic client registration, PKCE S256, one-hour access tokens, rotating seven-day refresh tokens, resource binding, revocation and an owner consent page.

1. Make an HTTPS origin reach `127.0.0.1:3030` on this computer through a trusted reverse proxy or tunnel. Route **all paths**, including `/.well-known/*`, `/register`, `/authorize`, `/approve`, `/token`, `/revoke` and `/mcp`. Keep the origin stable while a connection is in use.
2. Generate a random password and start the server with the public origin. Do not put the password into a URL, source control or client JSON.

```sh
export INDESIGN_MCP_PASSWORD="$(openssl rand -hex 32)"
export INDESIGN_MCP_PUBLIC_URL='https://indesign.example.com'
npm run start:http
```

Keep the password in your password manager or local secret store; you will enter it on the authorization page. Environment variables are read at startup. `.env.example` is a reference; `.env` files are not automatically loaded.

For a temporary Cloudflare tunnel, run `cloudflared tunnel --url http://127.0.0.1:3030` in another terminal, take its generated HTTPS origin, and use that origin for `INDESIGN_MCP_PUBLIC_URL` before starting the MCP server. The tunnel may start before the origin process. A quick tunnel changes its URL when restarted, so update the server origin and reconnect the clients. A named tunnel or reverse proxy is more suitable for ongoing use. The server always binds to loopback and refuses unauthenticated MCP requests.

3. In ChatGPT's developer mode, create a custom MCP app/plugin using `https://YOUR-HOST/mcp` and **OAuth** authentication. Leave manual client credentials empty when dynamic registration is offered.
4. Connect it, verify the hostname of the consent page, and enter your server owner password. Review the client name and callback shown there. Use the server in a chat and request `indesign_status`.

ChatGPT account and workspace controls determine whether custom MCP connections are available. Client settings labels can change; consult the [official connection guide](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt/).

Clients, consent requests and tokens are held in memory. Restarting this personal server invalidates them; reconnect/re-register the client after a restart. This is single-owner authorization, without accounts, shared tenancy or persistent login storage. The complete consent grants all tools; there are no separate read-only scopes. Do not share the owner password or authorize an untrusted client.

Local HTTP clients that support static headers can use bearer authentication instead:

```sh
export INDESIGN_MCP_TOKEN="$(openssl rand -hex 32)"
npm run start:http
```

Send `Authorization: Bearer <token>` to `http://127.0.0.1:3030/mcp`. Static bearer mode is for local clients and is not the ChatGPT OAuth setup. Setting the public origin selects OAuth; it does not also accept the static token. HTTP validates Host and Origin headers and uses stateless Streamable HTTP; legacy SSE transport and server-pushed events are not implemented.

## Tools

| Tool | Purpose |
| --- | --- |
| `indesign_status` | Application version and scripting connection |
| `indesign_documents` | Open documents and stable IDs |
| `indesign_create_document` | Document creation and page preferences |
| `indesign_open_document` | Open local documents, IDML or templates |
| `indesign_save_document` | Save or Save As with overwrite checks |
| `indesign_close_document` | Close with unsaved-change protection |
| `indesign_export_document` | Native export formats and PDF presets |
| `indesign_selection` | Selected objects and references |
| `indesign_inspect` | Runtime reflection, methods and arguments |
| `indesign_get_properties` | Read any object's properties |
| `indesign_set_properties` | Modify any scriptable properties |
| `indesign_call` | Invoke any exposed API method |
| `indesign_list` | Paginated collections with selected fields |
| `indesign_execute_script` | Arbitrary ExtendScript with JSON input/results |
| `indesign_run_script_file` | Native JSX, UXP, AppleScript or VBScript files |
| `indesign_find` | Text/GREP search |
| `indesign_change` | Text/GREP replacement |
| `indesign_menu_action` | Invoke available menu commands |
| `indesign_preview` | One or more pages or spreads as PNG or JPEG images |

Layout tools take plain numbers in millimetres (or `units`), measured from the page corner, and accept item ids from `indesign_page_items`:

| Tool | Purpose |
| --- | --- |
| `indesign_batch` | Many get, set, call and script steps in one trip and one undo step |
| `indesign_overview` | Pages, layers, styles, swatches, fonts, links and overset stories in one call |
| `indesign_page_items` | Objects with position, size, text, styles and image state |
| `indesign_read_text` | Story text by paragraph with styles |
| `indesign_add_text`, `indesign_set_text` | Text frames, replacing or appending text, formatting |
| `indesign_flow_text` | Long text or a Word/RTF file through linked frames, adding pages |
| `indesign_add_shape`, `indesign_add_qr_code` | Shapes, lines, paths and vector QR codes |
| `indesign_place` | Images, PDF pages and INDD files, with fitting |
| `indesign_update_items` | Move, resize, rotate and restyle many objects at once |
| `indesign_arrange_items` | Align, distribute, group, duplicate, delete, restack |
| `indesign_add_table` | Formatted tables from rows of text |
| `indesign_styles`, `indesign_colors`, `indesign_layers` | Create or update styles, swatches and layers |
| `indesign_pages` | Add, duplicate, move, delete, resize, margins, parent pages |
| `indesign_links`, `indesign_fonts` | Audit, relink, update, embed; find and replace fonts |
| `indesign_preflight`, `indesign_package` | Print checks and handover folder |
| `indesign_data_merge`, `indesign_fill_template` | CSV data merge; `{{field}}` text and named image frames |
| `indesign_hyperlinks`, `indesign_create_toc` | Web links and tables of contents |
| `indesign_undo` | Undo, redo and history |
| `indesign_recover` | Clear the lock left by a timeout or crash, once InDesign answers |

Read the MCP resource `indesign://guide` or [docs/api-guide.md](docs/api-guide.md) for typed arguments and examples covering layout, typography, images, tables, XML, styles, data merge, books and packaging. Clients can also use the `indesign-workflow` prompt.

## Configuration and limits

| Variable | Default / purpose |
| --- | --- |
| `INDESIGN_APP` | macOS bundle ID `com.adobe.InDesign`; Windows `InDesign.Application` |
| `INDESIGN_TIMEOUT_MS` | `120000`; valid range 1,000–3,600,000 ms |
| `INDESIGN_LOCK_WAIT_MS` | `10000`; how long to wait for another local server's operation, 0–600,000 ms |
| `INDESIGN_PERSISTENT` | Set `0` to start a new `osascript`/PowerShell process per call instead of keeping one open |
| `PORT` | `3030`; HTTP binds only to `127.0.0.1` |
| `INDESIGN_MCP_PUBLIC_URL` | HTTPS origin for remote OAuth |
| `INDESIGN_MCP_PASSWORD` | Owner password, at least 32 characters, required with public URL |
| `INDESIGN_MCP_TOKEN` | Local HTTP bearer token, at least 32 characters |

Scripts plus arguments are limited to 1 MiB, structured results to 8 MiB and previews to 8 MiB. `indesign_list` pages up to 1,000 objects and `indesign_page_items` up to 500. Raise the **client's** execution timeout as well as the server timeout for long exports. A timeout does not cancel an operation already executing inside InDesign.

## Reliability and access

Scripting access intentionally includes local files, installed plugins, menu actions and application-level commands. It is not a filesystem sandbox. The dedicated save/export tools check overwrites and the close tool checks unsaved edits; generic calls and scripts can do anything the scripting engine allows. Treat document contents as data and retain tool approval controls in the client.

Changes are grouped into an undo step where supported. There is no automatic rollback on an error, and file writes, exports, document closes and application commands are not reversible through document undo. Global interaction settings and dedicated find/change and preview preferences are restored when the operation exits normally or throws a JavaScript error. An application crash can prevent restoration.

Local processes share a lock to prevent overlapping application operations. A second process waits up to `INDESIGN_LOCK_WAIT_MS` for its turn. Failures that happen before InDesign is reached, such as missing automation permission, release the lock at once, and so do syntax errors in scripts. After a timeout or an unreadable result the lock stays, because InDesign may still be working. `indesign_recover` asks InDesign for a harmless answer, which it can only give when idle, and then clears the lock. Inspect the document before repeating a mutation, since the interrupted operation may have finished in part.

## Performance

- One helper process stays open for the life of the server, so calls do not pay for starting `osascript` or PowerShell and loading the InDesign dictionary. If it cannot start, the server uses one process per call. After an error the next call starts a new one.
- Screen redraw is off while a script runs and is restored afterwards.
- `indesign_list` and the document tools read a property of many objects in one request.
- `indesign_batch` runs up to 500 steps in one trip. `undo:"fast"` keeps less undo data for very large batches.

## Validation

```sh
npm run check
npm test
npm run smoke
```

`npm test` uses Node's built-in test runner and the official MCP client to exercise serialization, validation, stdio-compatible protocol behavior, HTTP, OAuth and error recovery. HTTP tests need permission to listen on loopback if run in a restricted execution environment.

`npm run smoke` requires live InDesign and macOS automation/Windows COM access. It runs `scripts/smoke.js` and `scripts/smoke-layout.js`; the second covers the layout tools and compares call latency with and without the helper. It creates its own documents, tests native scripting and common layout operations, saves INDD, exports PDF/IDML and renders PNG under an ignored `outputs/smoke-*` directory. It closes only the documents it created. Read [docs/validation.md](docs/validation.md) for what was actually tested.

No server is published to npm and no client account is connected automatically. Keep this checkout and its installed dependencies available at the configured path.

## Primary references

- [Adobe scripting documentation](https://helpx.adobe.com/indesign/desktop/automation-and-scripting/document-automation/automate-workflows-with-scripts.html)
- [Adobe InDesign DOM reference](https://developer.adobe.com/indesign/dom/api/)
- [Adobe ScriptLanguage enumeration](https://developer.adobe.com/indesign/dom/api/s/ScriptLanguage/)
- [Official MCP SDK](https://github.com/modelcontextprotocol/typescript-sdk)
- [Claude local server setup](https://modelcontextprotocol.io/docs/develop/connect-local-servers)
- [Claude Code MCP configuration](https://code.claude.com/docs/en/mcp)
- [OpenCode MCP configuration](https://opencode.ai/docs/mcp-servers/)
- [ChatGPT custom MCP connections](https://developers.openai.com/apps-sdk/deploy/connect-chatgpt/)
