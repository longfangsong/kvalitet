# Contributing

| Layer | Holds | May use |
|---|---|---|
| `src/domain/` | business rules and concepts; no I/O, no clock | itself |
| `src/application/` | the order of steps of each use case | `domain`, `infra` |
| `src/infra/` | files, network, external formats | types of `domain` only |

The files in a directory are the same kind of thing. Use the words of CONTEXT.md.
