# Leilão de Veículos — Petrópolis

Aplicação local para consultar os lotes do leilão de veículos da Sevidanes
Leiloeira (veículos apreendidos pela CPTRANS, Petrópolis/RJ). Um coletor
percorre todas as páginas do leilão no site, visita cada lote e grava tudo em
`data/veiculos.json`. A página lê esse arquivo e oferece filtros, ordenação,
tabela, cartões com foto e um popup de detalhes com galeria e histórico de lances.

## Executar

É necessário Node.js 20 ou superior. No diretório do projeto:

```powershell
npm install
npm run dev
```

O `npm run dev` abre <http://localhost:8001> no navegador, observa `src/` e
recarrega a página a cada alteração. Para iniciar sem observar mudanças, use
`npm run serve`. A porta pode ser trocada com a variável `PORT`.

## Coletar os dados

```powershell
npm run coletar
```

Percorre `https://www.sevidanesleiloeira.com.br/leiloes/172?page=N` até a última
página informada pelo site ("Página X de N"), abre cada lote e lê o JSON que a
própria página do lote embute (valores, lances e fotos). Para outro leilão,
defina `LEILAO_ID` antes do comando. A coleta usa poucas requisições
simultâneas, com pausa entre elas, e tenta de novo em caso de falha.
Um lote que não puder ser lido é listado ao final, sem interromper os demais;
nesse caso o comando termina com código 1.

O arquivo só é substituído quando a coleta termina (gravação atômica). Se
`data/veiculos.json` não existir quando a página for aberta, a primeira coleta
é feita automaticamente. Na página, o botão **Atualizar do site** faz uma nova
coleta em segundo plano e mostra o andamento; se ela falhar, os dados
anteriores continuam valendo.

A coleta também consulta a tabela FIPE (veja abaixo). Para consultar só a FIPE,
sem coletar o site de novo, use:

```powershell
npm run fipe
```

## Valor FIPE

Os valores vêm da API pública da FIPE mantida pela Parallelum
(`fipe.parallelum.com.br`). Para cada veículo, a aplicação lista os modelos da
marca que existem no ano-modelo e combustível do lote, escolhe o nome mais
parecido com o do leilão e consulta o preço. Ficam gravados em `fipe` o valor,
o modelo e o código FIPE, o mês de referência e o grau de semelhança dos nomes
(`confianca`, de 0 a 1). Em `fipeDiferenca` fica a diferença percentual entre o
lance atual do lote (ou o lance inicial, se ainda não houver lances) e a FIPE.

A tela mostra duas porcentagens:

- **% FIPE** (tabela e "Valor FIPE" nos detalhes): lance atual em relação à FIPE.
  É a usada na ordenação "Maior desconto sobre a FIPE".
- **Diferença real** (cartões e "Diferença real para a FIPE" nos detalhes, em
  vermelho): custo estimado (lance + comissão + taxas) somado à lista de
  compras da vistoria, em relação à FIPE. Muda na hora ao editar a lista.

No cartão, o valor grande é o **custo total** (lance + comissão + taxas + lista
de compras); o lance atual (ou inicial) aparece logo abaixo.

**Desconto mín. (%)**, no topo da página (antes de Exportar), define o desconto real mínimo
que um veículo deve ter. Quando o desconto real é menor que esse valor (ou o
custo passa da FIPE), a porcentagem fica com fundo laranja e texto branco, o
custo total do cartão fica laranja e o fundo do cartão e do popup de detalhes
fica laranja claro. O valor fica guardado no navegador; deixe vazio para
desligar o destaque.

- O casamento é automático e pode apontar para outra versão do mesmo modelo,
  principalmente quando o leilão traz pouca informação (ex.: "Fiesta Flex").
  Confira o modelo FIPE no popup de detalhes.
- Quando nenhum modelo é parecido o bastante, o veículo fica sem FIPE em vez de
  receber um valor duvidoso.
- A FIPE se refere a veículos em condições normais de uso; os lotes podem estar
  sem placa, depenados ou com outras ressalvas.
- A API gratuita limita as consultas (cerca de 500 por dia). As respostas ficam
  guardadas em `data/fipe-cache.json` por 20 dias, então novas coletas quase
  não consultam a API. Se o limite for atingido, os veículos restantes ficam
  sem FIPE e basta rodar `npm run fipe` mais tarde. Com um token da Parallelum,
  defina `FIPE_TOKEN` para ter um limite maior.

### O que é gravado

Para cada lote: número, link, tipo (moto/carro), marca, modelo, versão, ano de
fabricação/modelo, placa, chassi, renavam, motor, cor, combustível, observação,
ressalvas, avaliação, lance inicial, lance atual, incremento, próximo lance
mínimo, taxas, custo estimado, número de lances, histórico de lances, fotos e
valor FIPE.

Na interface, cada cartão mostra a FIPE riscada acima do valor atual e, ao lado
dele, a diferença percentual em vermelho. A tabela tem as colunas FIPE e % FIPE,
e os resultados podem ser ordenados pelo maior desconto sobre a FIPE.

Do histórico de lances são guardados apenas o apelido, cidade/UF, valor e data,
como o site exibe publicamente; o nome completo dos licitantes não é gravado.

### Normalização

- **Tipo**: vem da URL do lote (`/veiculos/motos/`, `/veiculos/carros/`...).
- **Marca**: remove prefixos de importação (`I/`, `Imp/`) e da montadora
  (`Jta/Suzuki` → Suzuki) e unifica apelidos (`Vw` → Volkswagen,
  `Chev`/`Gm` → Chevrolet, `M.Benz` → Mercedes-Benz).
- **Modelo**: família do modelo, que agrupa as versões (`Cg 160 Fan` e
  `Cg150 Titan` → CG). A versão completa aparece na tabela e na busca.
- **Combustível**: `Alco/Gasol` → Flex; `Gasolina/Alcool/Gas Natural` → Flex/GNV.
- **Ressalvas**: extraídas da observação do lote (sem placa no físico, outro
  estado, primeiro emplacamento, placa adulterada/divergente, sem motor,
  parcialmente depenado etc.).
- **Valor**: lance atual quando há lances; senão, o lance inicial.
- **Custo estimado**: valor + comissão (%) + taxas fixas informadas no lote.
  Não inclui débitos, transferência, regularização ou remoção.

## A partir do lote

Com o leilão em andamento, o campo **A partir do lote**, no topo da página (ao
lado de Desconto mín.), ignora por completo os lotes de número menor. Com `100`:

- resultado, Top 20, opções e contagens dos filtros, listas de desejos e
  descartados, setas do popup e links de veículo consideram só os lotes 100 em
  diante;
- **Atualizar do site** (e a primeira coleta, quando ainda não há
  `data/veiculos.json`) não abre os lotes anteriores: o número de cada lote é
  lido na listagem, e o arquivo gravado só traz os lotes a partir do 100. Para
  voltar a ver os anteriores, esvazie o campo e atualize do site de novo.

O valor fica guardado só na sessão do navegador (`sessionStorage`): vale
enquanto a aba estiver aberta. Na API, a coleta recebe o parâmetro
`aPartirDoLote` (`POST /api/coleta?aPartirDoLote=100`); valor que não seja
inteiro positivo responde 400. `npm run coletar` continua coletando todos os
lotes.

## Filtros

- **Busca livre**: modelo, placa, chassi, renavam, nº do lote, cor; várias
  palavras são combinadas com "e". Para ir direto a um lote, digite
  `Lote 78` (ou `lote nº 78`): o número casa exatamente, sem trazer os lotes
  178 ou 780. Também vale uma faixa (`lote 20-25`) e mais de um lote
  (`lote 5 lote 9`, combinados com "ou").
- **Tipo → Marca → Modelo**: seleção múltipla em cascata. Cada opção mostra
  quantos veículos restariam. Ao mudar o tipo, marcas e modelos que deixaram de
  existir são desmarcados.
- **Cor, Combustível e Ressalvas**: seleção múltipla com contagens.
- **Ano mín./máx.** (ano do modelo) e **Valor mín./máx.**, com faixas rápidas
  de valor.
- **Somente sem lances** e **Somente sem ressalvas**.
- **Ordenar por**: nº do lote (crescente ou decrescente), valor, ano, disputa (nº de lances) ou maior
  alta sobre a avaliação.

Seleções do mesmo filtro são combinadas com "ou"; filtros diferentes, com "e".
O Top 20 mostra os menores valores
entre os resultados filtrados.

## Navegar entre os veículos

No popup de detalhes, as setas **‹** e **›** (ou as setas do teclado) passam
para o veículo anterior ou o próximo, na ordem do resultado e somente entre os
veículos que passam nos filtros atuais. Enquanto se digita na vistoria, as
setas do teclado movem o cursor normalmente. No celular o popup ocupa a tela
toda e o cabeçalho com as setas fica fixo no topo ao rolar.

## Link de cada veículo

Ao abrir os detalhes de um veículo, o endereço da página ganha `#veiculo-<id>`
(por exemplo, `http://localhost:8001/#veiculo-2423`). Esse link abre a página já
com os detalhes daquele veículo, e serve para mandar a alguém ou salvar nos
favoritos. Fechar o popup ou usar o botão Voltar do navegador tira o link. Se o
veículo não estiver mais na coleta, a página avisa e mostra a lista normalmente.

## Lista de desejos e descartados

O coração nos cartões, na tabela e no popup de detalhes adiciona ou remove o
veículo da lista de desejos; o ✕ descarta o veículo ou o restaura. Um veículo
não fica nas duas listas: desejar um descartado o restaura, e descartar um
desejado o tira dos desejos.

Os descartados somem do resultado e do Top 20. A opção **Exibir** escolhe entre
**Todos** (sem os descartados), **Somente desejos** e **Descartados**; as duas
últimas combinam com os demais filtros e escondem o Top 20.

As listas ficam guardadas neste navegador (e podem ser levadas para outro com **Exportar**/**Importar**), pelo identificador do lote, e
continuam valendo depois de **Atualizar do site**. Elas não são compartilhadas
com outros navegadores e se perdem se os dados do site forem apagados no
navegador.

## Vistoria e lista de compras

Veículos com qualquer dado de vistoria (checklist, observações ou lista de
compras) ganham o selo verde **VERIFICADO** sobre a foto, no canto direito do
cartão.

No popup de detalhes, a seção **Vistoria** traz um checklist adaptado ao tipo
(carro ou moto). Cada item pode ser marcado como **Não visto**, **OK** ou
**Problema** e ter uma anotação. Em um item com problema, **+ Compras** leva o
item (com a anotação) para a **Lista de compras**, onde se informa o valor de
cada peça ou serviço. O popup soma o custo estimado do lote com a lista de
compras no **Total estimado**. A tabela (coluna Vistoria) e os cartões mostram
o número de problemas e o valor das compras.

Tudo é guardado na hora, neste navegador, como a lista de desejos.

## Exportar e importar

**Exportar**, no topo da página, baixa um arquivo `.json` com a lista de
desejos, os descartados e as vistorias. **Importar** carrega esse arquivo em
outro navegador ou aparelho (por exemplo, do celular usado no pátio para o
computador). A importação pede confirmação e **soma** o conteúdo do arquivo ao
que já está guardado no navegador de destino, sem apagar nada:

- desejos e descartados são unidos; um lote desejado em qualquer um dos lados
  fica na lista de desejos (sai dos descartados);
- vistorias do mesmo lote são mescladas: a situação marcada no aparelho de
  destino prevalece (a do arquivo só preenche itens ainda não vistos),
  observações diferentes são juntadas e itens novos da lista de compras são
  acrescentados (itens iguais, mesmo nome e valor, não se repetem).

Importar o mesmo arquivo mais de uma vez não duplica nada.

## Publicar na Vercel

A versão publicada é estática (HTML + JavaScript em `dist/`), com os dados de
`data/veiculos.json` embutidos. Por isso ela não tem o botão **Atualizar do
site**: para atualizar os dados publicados, colete localmente e envie ao GitHub.

```powershell
npm run coletar      # atualiza data/veiculos.json
npm test
git add data/veiculos.json data/fipe-cache.json
git commit -m "dados: nova coleta"
git push             # a Vercel publica sozinha a cada push na branch principal
```

Para gerar e conferir a versão estática localmente: `npm run build` (saída em
`dist/`).

### Configuração inicial (uma vez)

1. Na Vercel, **Add New → Project** e importe o repositório do GitHub. O
   `vercel.json` já define instalação (`npm ci`), build (`npm run build`) e a
   pasta publicada (`dist`); não é preciso mudar nada nessa tela.
2. Em **Settings → Environment Variables**, crie `AUTH_USER` e `AUTH_PASSWORD`
   (para Production e Preview) e faça um novo deploy.

O `middleware.js` exige esse usuário e senha (login do próprio navegador) antes
de entregar qualquer arquivo, inclusive `veiculos.json`. Sem as duas variáveis,
o site responde "bloqueado" em vez de ficar aberto.

A lista de desejos, os descartados e as vistorias continuam guardados no
navegador de cada aparelho; use **Exportar**/**Importar** para levá-los de um
aparelho para outro.

## Avisos

Os dados são uma cópia do site no momento da coleta, e os lances mudam a todo
momento. Confira o lote, o edital e as condições no site oficial antes de dar
um lance. As fotos são carregadas diretamente do servidor de arquivos da
leiloeira.

## Testes

```powershell
npm test
```
