# Fixtures

`mochad-session.txt`: lines in the exact format mochad 0.1.x writes to its
clients. The first block is the sample session of mochad's own README
(Brian Uechi, GPL-3.0, quoted as data); the rest follows the formats of its
`decode.c` (`sockprintf` calls), with invented addresses.

`gladys-feature-table.json`: the category/type couples, units and poll
frequencies the Gladys front knows, extracted from the core code.
