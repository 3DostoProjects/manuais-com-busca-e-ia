# Manuais com Busca e IA

Central de manuais em Markdown com busca, editor e um assistente de IA que responde com base no que você escreveu e cita o arquivo de onde tirou.

Material aberto e gratuito para consulta, estudo e download. É a minha forma de retribuir o que aprendi com a comunidade open source.

## O que faz

- **Lê e organiza:** mostra a sua pasta de arquivos `.md` em árvore, com tabelas e código colorido.
- **Edita no navegador:** usa o Monaco, o editor do VS Code. Dá para criar e apagar arquivos também.
- **Busca em tudo:** `Ctrl+K` procura em todos os manuais.
- **Responde perguntas:** o assistente encontra os trechos certos, responde em português e mostra as fontes, que abrem com um clique.
- **Versiona, se você quiser:** um botão faz o commit do arquivo no seu [Gitea](https://about.gitea.com).

## Como funciona

```text
Navegador --> FastAPI --> pasta manuais/ (arquivos .md)
                 |
                 +------> índice em dados/ --> trechos mais próximos --> OpenAI --> resposta com fontes
```

A técnica se chama RAG: os manuais são divididos em trechos, cada trecho vira um vetor, e a pergunta busca os mais parecidos. Aqui isso cabe em um arquivo só, [app/rag.py](app/rag.py), sem banco de vetores.

## O que você precisa

- Docker com Docker Compose
- Uma chave da [API da OpenAI](https://platform.openai.com/api-keys), paga por uso, só para o assistente. Sem ela, o resto funciona

## Como usar

1. Copie a configuração e, se for usar a IA, preencha `OPENAI_API_KEY`:

   ```bash
   cp .env.example .env
   ```

2. Coloque os seus arquivos `.md` na pasta `manuais/`. Já existe um de exemplo.
3. Suba:

   ```bash
   docker compose up -d --build
   ```

4. Abra http://localhost:8091 e clique em **Indexar IA**. Repita a indexação quando mudar os manuais.

Sem Docker, com Python 3.12:

```bash
cd app
pip install -r requirements.txt
uvicorn main:app --port 8091
```

Nesse caso, a configuração vem das variáveis de ambiente do terminal, e não do `.env`.

## Segurança e privacidade

- **Não tem login.** Quem abre a página lê, edita e apaga os manuais. Por padrão, só o próprio computador acessa. Se abrir para a rede com `BIND=0.0.0.0`, faça isso só em rede privada, nunca direto na internet.
- **A IA envia texto para a OpenAI.** Ao indexar, o conteúdo de todos os `.md` vai para a API. Não guarde senhas nem chaves nos manuais.
- O índice em `dados/` contém o texto dos manuais. O `.gitignore` já o deixa de fora, junto com o `.env` e os seus arquivos.
- A página carrega o editor, as fontes e o leitor de Markdown da internet.

## Licença

MIT. Veja o arquivo [LICENSE](LICENSE). FastAPI, Monaco Editor, marked, DOMPurify e highlight.js são carregados à parte e têm as próprias licenças. Projeto independente, sem vínculo com a OpenAI nem com o Gitea.

---

**Dostoiewsky Carvalho** | [DostoLab Tecnologia LTDA](https://dostolab.com.br)
