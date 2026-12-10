-- Rode UMA vez, SOMENTE no banco da AWS (RDS), em bancos que vieram da versão antiga da main.
--
-- Por quê: a V30 (e a V14 antiga) converteu as fotos de perfil que ficavam no disco do backend
-- (/uploads/fotos/...) em chaves "fotos/...". Esses arquivos nunca foram enviados ao S3: a foto aparecia
-- quebrada e o S3 respondia 403/404. Nenhum código atual grava com o prefixo "fotos/" (perfil usa "perfil/"),
-- então limpar a chave só devolve o avatar padrão; a pessoa pode enviar a foto de novo pelo perfil.
--
-- Não rode no desenvolvimento local: lá os arquivos existem em uploads/fotos e continuam funcionando.
--
-- Exemplo (de uma máquina com acesso ao RDS):
--   psql "host=<endpoint-rds> dbname=jaf_db user=<usuario>" -f deploy/limpar-fotos-antigas-s3.sql
BEGIN;
UPDATE funcionario SET foto_chave = NULL WHERE foto_chave LIKE 'fotos/%';
COMMIT;
