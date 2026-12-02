## MODIFIED Requirements

### Requirement: Runtime feature flags
The web SHALL read `FEATURE_CONTENT_API` from the server environment at request time (never `NEXT_PUBLIC_`, never inlined at build), and a missing or unrecognized value MUST be treated as off.

#### Scenario: Flag value comes from the runtime environment
- **GIVEN** one image started twice, with `FEATURE_CONTENT_API=true` and without the variable
- **WHEN** the flag module is evaluated on the server
- **THEN** it returns on for the first container and off for the second
- **AND** the client bundle contains no `FEATURE_` value
