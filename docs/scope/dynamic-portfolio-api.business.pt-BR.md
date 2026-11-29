# Escopo de negócio - Portfólio dinâmico

## Problema de negócio
Hoje o portfólio é uma página fixa: todo texto, projeto e imagem está "embutido" no site. Para mudar qualquer informação (um novo projeto, uma nova experiência, um novo texto) é preciso mexer no código e publicar o site novamente. Isso torna as atualizações lentas, arriscadas e dependentes de um desenvolvedor.

## Valor esperado
- As informações do site passam a vir de uma base de dados própria, separada da aparência da página.
- Atualizar conteúdo deixa de exigir alterações no desenho do site.
- Base pronta para, no futuro, ganhar uma área administrativa sem refazer o site.
- Uma nova seção de narrativa deixa a apresentação mais marcante e memorável para quem visita.
- As imagens ficam guardadas em um espaço de armazenamento próprio, com endereço público e estável.

## O que será entregue
- O topo da página (localização, função e formação) passa a exibir dados vindos da base.
- Habilidades, trajetória profissional e projetos passam a ser carregados da base, mantendo a aparência atual.
- Uma nova seção de textos, logo após a seção animada já existente: a página "fixa" na tela e, conforme a pessoa rola, cada texto aparece em sequência, de forma contínua e suave.
- As imagens passam a ser carregadas do armazenamento próprio.
- O conteúdo inicial será carregado de forma pronta, reproduzindo o que o site mostra hoje, mais os textos da nova seção.
- Se a base de dados estiver fora do ar, o site continua abrindo e cada parte afetada mostra um aviso discreto de indisponibilidade.
- Para quem prefere menos movimento no dispositivo, os textos da nova seção aparecem como uma lista simples.

## Fora do escopo
- Área administrativa ou qualquer tela para editar conteúdo (por enquanto, o conteúdo é carregado de forma pronta).
- Qualquer forma de alteração de dados aberta ao público.
- Mudança de visual, tema ou idioma (o site continua em português).
- Links de redes sociais, nome e rodapé continuam como estão hoje.
- A seção animada já existente continua com o conteúdo atual.

## Principais riscos e impactos
- Se o serviço de dados falhar, o visitante verá avisos no lugar das informações; o site deixa de ser totalmente independente.
- A página pode carregar um pouco mais devagar do que a versão fixa.
- A animação da nova seção pode se comportar diferente em celulares; será validada.
- A criação do espaço de armazenamento das imagens depende de uma aprovação específica de infraestrutura.
- Os textos da nova seção ainda precisam ser fornecidos; sem eles, o conteúdo final não pode ser carregado.

## Critérios de sucesso
- O site publicado mostra o mesmo conteúdo e a mesma aparência de hoje, agora vindo da base de dados.
- A nova seção aparece logo após a seção animada existente, com os textos aparecendo em sequência durante a rolagem.
- Uma mudança de conteúdo na base aparece no site sem alterar o desenho da página.
- Com a base indisponível, o site abre e mostra avisos discretos nas partes afetadas.
- As imagens carregam do armazenamento próprio.
- O resultado é aceito pelo responsável após a publicação em produção.
