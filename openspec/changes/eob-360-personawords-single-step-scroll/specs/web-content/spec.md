## ADDED Requirements

### Requirement: PersonaWords advances one word per scroll gesture
PersonaWords SHALL pin while its words are shown and MUST advance exactly one word per scroll gesture, fading the current word out and the next in once, and MUST come to rest on a fully visible word. After the last word one more gesture MUST release the pin. Under `prefers-reduced-motion` the words MUST render as a static list without pin or animation. It MUST NOT depend on the API.

#### Scenario: One gesture advances one word
- **GIVEN** PersonaWords is pinned on its first word
- **WHEN** the visitor performs one wheel gesture down
- **THEN** the second word is fully visible and the first is not

#### Scenario: Last word releases the pin
- **GIVEN** the last word is shown
- **WHEN** the visitor scrolls down once more
- **THEN** the page continues to the next section

#### Scenario: Reduced motion
- **GIVEN** `prefers-reduced-motion: reduce`
- **WHEN** the home page renders
- **THEN** all words are visible as a static list and the section is not pinned
