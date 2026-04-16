# Biblioteca de Estudos

Sistema web para alunos acessarem livros em PDF, registrarem progresso de leitura e responderem verificacoes rapidas. Professores e coordenadores acompanham o desempenho pelo painel.

Agora o projeto tem frontend e backend.

## Tecnologias

- Frontend: HTML, CSS e JavaScript.
- Backend: Node.js com Express.
- Banco de dados: SQLite.
- Upload de PDFs: pasta `backend/uploads`.

## Como rodar

1. Instale o Node.js: https://nodejs.org
2. Abra o arquivo `iniciar-backend.bat` ou rode os comandos abaixo no terminal.
3. Instale as dependencias:

```bash
npm install
```

4. Inicie o servidor:

```bash
npm run dev
```

5. Abra no navegador:

```text
http://localhost:3000
```

Nao abra o `index.html` diretamente depois que o backend foi adicionado. A pagina precisa ser aberta pelo endereco `http://localhost:3000` para conseguir buscar os dados da API.

## O que ja funciona

- Tela inicial de login.
- Entrada com usuario e senha para alunos e professores.
- Aba Administracao escondida ate o usuario entrar como administrador ou coordenador.
- Area do aluno com selecao de estudante.
- Biblioteca com livros por disciplina e ano.
- Upload e abertura de PDFs pelo backend.
- Registro de progresso de leitura no banco SQLite.
- Pergunta de verificacao para cada livro.
- Painel do professor com alunos ativos, media de progresso, livros concluidos e status por aluno.
- Administracao de alunos, professores e coordenadores.
- Cadastro e remocao de livros.
- Cadastro e remocao de pessoas.

## Acessos de exemplo

- Aluno: `ana` / `aluno123`
- Professor: `prof.lucia` / `prof123`
- Coordenador: `coord.paulo` / `coord123`
- Administrador: `admin` / `admin123`

Ao cadastrar uma pessoa na Administracao, informe tambem o usuario e a senha inicial dessa pessoa.

## Estrutura

```text
backend/
  data/
    library.db
  uploads/
    PDFs enviados
  server.js
index.html
styles.css
app.js
package.json
iniciar-backend.bat
```

As pastas `backend/data` e `backend/uploads` sao criadas automaticamente quando o servidor inicia.

## Proximo passo recomendado

Para virar um sistema completo de escola, os proximos passos sao:

- Login com senha para aluno, professor, coordenador e administrador.
- Permissoes por perfil.
- Cadastro de turmas.
- Vinculo de professores com turmas.
- Vinculo de livros por turma, disciplina ou serie.
- Relatorios por aluno, turma, professor, disciplina e periodo.
- Hospedagem online do backend e dos PDFs.
