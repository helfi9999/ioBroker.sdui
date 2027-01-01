# ioBroker.sdui

Unofficial community adapter for SDUI school timetables and
school news in ioBroker, including two VIS 2 widgets.

**Official SDUI website:** https://sdui.de/

**License:** MIT

> This is an independent community project.
> It is not affiliated with or endorsed by SDUI.

## Features

### Timetable

- Retrieve school timetable data from SDUI.
- Display weekly timetables from Monday to Friday.
- Show subjects, teachers, rooms and lesson times.
- Highlight substitutions and cancelled lessons.
- Configure subject colors and timetable appearance.
- Navigate between available timetable weeks.
- Retrieve future holiday information when provided by SDUI.
- Provide timetable data as ioBroker states, HTML and JSON.

### School news

- Retrieve available SDUI school news.
- Display messages in a VIS 2 dialog.
- Show a news indicator and unread message count.
- Mark individual messages as read.
- Mark all messages as read.

News read-status actions interact with SDUI. Timetable
retrieval is read-only.

## VIS 2 widgets

The adapter includes a widget set named **SDUI Widgets**.

Two widgets are available:

1. **Timetable (inventwo style)**
   - Weekly timetable display
   - Configurable appearance

2. **SDUI logo with news dialog**
   - SDUI logo
   - Unread news indicator
   - News dialog
   - Read-status controls

Both widgets include preview images in the VIS 2 editor.

Legacy widget bundles are retained for compatibility with
existing VIS 2 projects.

## Requirements

- A working ioBroker installation
- A supported Node.js version
- VIS 2 for the included widgets
- An SDUI account with access to school data
- Network connectivity to the SDUI service

Available data and actions depend on the permissions of
the SDUI account and the school's configuration.

## Installation

The adapter is published on npm as `iobroker.sdui`.

Installation through the ioBroker adapter list will be available
once the adapter has been added to the official ioBroker repository.

Until then, the adapter is intended for experienced users
testing the community release.

Back up your ioBroker installation before updating an adapter.

## Configuration

Open the SDUI adapter settings in ioBroker Admin.

The configuration includes:

- **identifier**: SDUI login identifier
- **password**: SDUI password
- **schoolSearch**: School search input
- **slink**: School selection
- **userId**: User selection
- **intervalMinutes**: Polling interval
- **daysPast**: Past timetable range
- **daysFuture**: Future timetable range
- **downloadNewsPdfs**: Allow on-demand PDF attachment downloads (disabled by default)

Some settings may require an active SDUI login or school
selection before values become available.

After saving the configuration, verify that the adapter
connects successfully and creates timetable/news states.

Never publish account credentials, authentication tokens
or personal school data.

## ioBroker data points

Examples for the first adapter instance:

### Timetable

- `sdui.0.timetable.weekGrid.html`
- `sdui.0.timetable.weekGrid.json`
- `sdui.0.timetable.weekGrid.navigationHtml`

Additional timetable, substitution and holiday data
points may be available depending on the SDUI response.

### News and controls

- `sdui.0.news.items`
- `sdui.0.news.count`
- `sdui.0.news.unread`
- `sdui.0.news.markRead`
- `sdui.0.news.markAllRead`
- `sdui.0.control.refresh`

Use control states only for their documented actions.

### Download a news PDF (experimental)

Enable **Allow PDF attachment downloads on demand** in the instance configuration
(disabled by default). Only an explicit request downloads a PDF; news polling
continues to expose attachment metadata only. If the option is disabled,
download requests return `download_disabled`. As an ioBroker administrator, write the following JSON
to `sdui.0.news.downloadPdf` with `ack=false` (replace the example IDs with IDs
from `news.items`):

```json
{"newsId":"123","attachmentId":"456"}
```

Wait for `sdui.0.news.downloadStatus` to report `status: "ready"`. Its `path`
contains a file-store ID and filename, e.g.
`sdui.0.attachments/current.pdf`. Use the ioBroker file
API to read it, not a public web URL. This also supports authorized MCP clients
(such as an ioBroker MCP connector with file-read access) without exposing
SDUI credentials or signed download URLs. The file store and command/result objects
are administrator-only; ACLs are applied to existing objects at startup and
verified after updating them. New files are created with ACL mode `0x600`
and checked before publishing the path. PDF downloads fail closed if these
checks fail. MCP must run as an authorized administrator (not an anonymous
session configured with administrator rights).
The download does not mark the news as read. Only one scratch PDF per instance
is retained, for at most 15 minutes while the adapter is running. The
`expiresAt` field in the ready status indicates the deadline. The adapter
automatically deletes the file at expiry and changes the matching status to
`expired`; cleanup failures are retried. Any leftover scratch PDF is removed
on restart, including after an interrupted process, and on normal shutdown.
A consumer should read the file completely (checking the status IDs), then
delete it via the ioBroker file API before requesting another file. No
archive is kept. If the consumer has already removed it, expiry is harmless.

Only news from the current verified first feed page is supported. Download
references are obtained afresh and never stored or logged. HTTPS hosts are
restricted to explicitly allowlisted origins (including the verified OVH storage
origin `https://s3.de.io.cloud.ovh.net`); authentication is sent only to the SDUI
API, never to the shared storage server. Other origins fail closed pending live API verification. The
admin-only error status may report blocked HTTPS origins and the rejection reason
for diagnosis; it never includes paths, query strings, credentials or signed links.
The maximum PDF size is 64 MiB. No external storage or cloud uploads are enabled.

## JSON timetable fields

The simplified timetable, substitution and cancellation JSON states use the following field names. Raw JSON states have a different structure:

| Field | Meaning |
|---|---|
| `datum` | Lesson date |
| `stunde` | Lesson period |
| `beginn` | Start time |
| `ende` | End time |
| `fach` | Subject |
| `lehrer` | Teacher |
| `raum` | Room |
| `status` | Lesson status |

These German field names are retained for backward compatibility
with existing VIS views, Blockly scripts and JavaScript automations.

## Privacy and security

This adapter connects to SDUI using the configured account.

- Keep your SDUI credentials private.
- Do not publish ioBroker backups or instance configuration.
- Do not share screenshots containing student information.
- Check your school's rules and applicable privacy
  requirements before displaying school data publicly.
- News read-status actions may modify the read state
  associated with your SDUI account.

No real student data or credentials are included in this
public source repository.

## Development

Developer instructions are available in [DEVELOPMENT.md](DEVELOPMENT.md).

## Changelog

### 0.6.31

- Removed temporary login and JWT diagnostics.
- Removed internal historical holiday diagnostics.
- Improved README formatting and development documentation.

### 0.6.30

- Added missing ioBroker release notes for version 0.6.29.
- Updated multilingual release notes for all supported languages.

### 0.6.29

- Updated configuration keys and state names to English.
- Preserved compatibility with existing subject color settings.
- Protected lesson states with custom configurations from automatic deletion.
- Updated existing object names without changing custom settings.
- Improved documentation, translations, and log messages.
- Added regression tests for object name updates.
- Improved automated validation and release preparation.

### 0.6.28

- Added the official ioBroker release script for automated future releases.

- Completed release note translations for all supported languages.


### 0.6.27

- Added missing release notes for version 0.6.26.


### 0.6.26

- Renamed adapter display title to "Sdui" in all supported languages.


### 0.6.25

- Updated Node.js and ioBroker compatibility requirements.
- Added admin translations for eleven languages.
- Improved responsive admin configuration.
- Updated repository metadata, documentation and CI workflow.


### 0.6.24

- Combined SDUI timetable and school news widgets for VIS 2.
- Added preview images for both widgets.
- Retained legacy widget compatibility.


## License

Copyright (c) 2026-2027 helfi9999 helfi9999@gmail.com

MIT License. See [LICENSE](LICENSE).
