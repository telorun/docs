Returns the Telo documentation at an address as Markdown: a page, one section of it (`#heading`) or a standard library kind with its pinned import line and fields. Takes an address as search_documentation or a link gives it, such as `/build/testing` or `https://docs.telo.run/build/testing`. A page over 32 KiB stops at a whole section and lists the rest; a section over 32 KiB is read in parts, each listed with its address and, where it has no heading of its own, its `part` number.

Before writing the first file, read the pages for the work:
- the first Telo application: /learn/first-http-api and /learn/how-telo-works; without the `telo` command, /learn/getting-started first
- any screen: /build/user-interfaces
- storing data: /build/talking-to-a-database
- several steps, or work that must survive a crash: /build/composing-behaviour and /build/durable-execution
- tests, and tests with a real service: /build/testing and /build/integration-tests
- a library: /extend/design-library
- packaging or deploying: /deploy

For modules published by others: /build/coding-agents.
