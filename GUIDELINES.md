# Diretrizes

- Código, nomes, commits e branches em en-US; documentação e texto dos posts em pt-BR; descrições de teste (`describe`/`it`) em pt-BR.
- TDD: teste antes da implementação, RED mostrado depois GREEN. BDD: funções en-US, descrições pt-BR.
- Cobertura mínima de 90% no código novo. Commits pequenos (Conventional Commits).
- O contrato em `contracts/` é a fonte da verdade e não é editado fora da fase de bootstrap.
- Nunca publicar: `LINKEDIN_DRY_RUN=true` por padrão, sem URL real de LinkedIn ou Discord, segredos só `change-me-dev-only`.
- Infra: imagens com tag fixa (nunca `:latest`), containers não-root, `mem_limit`, portas só em `127.0.0.1`.
- Ferramentas Node/Python só via Docker one-shot `-m 1500m`; nada de `compose up` nos testes.
- Mudança de arquitetura exige um ADR em `docs/adr/`.
