-- Fotos de perfil e de obra no armazenamento de arquivos (S3 na AWS, disco local em desenvolvimento),
-- servidas só por URL temporária. Na main esta migration era a V14; aqui vem depois das V14–V29 da
-- branch de correções. IF NOT EXISTS: bancos que já rodaram a V14 antiga da main têm estas colunas.
ALTER TABLE funcionario ADD COLUMN IF NOT EXISTS foto_chave VARCHAR(255);
ALTER TABLE obra ADD COLUMN IF NOT EXISTS foto_chave VARCHAR(255);
-- Arquivo enviado para leitura por OCR; vira a nota fiscal do gasto sem novo upload.
ALTER TABLE ocr_processamento ADD COLUMN IF NOT EXISTS arquivo_chave VARCHAR(255);

-- Fotos antigas ficavam em uploads/fotos e eram servidas em /uploads/fotos.
UPDATE funcionario SET foto_chave = SUBSTRING(foto_url, 10)
WHERE foto_url LIKE '/uploads/fotos/%' AND foto_chave IS NULL;

-- foto_url passa a guardar somente os avatares padrão do frontend.
UPDATE funcionario SET foto_url = NULL
WHERE foto_url IS NOT NULL AND foto_url NOT LIKE '/assets/Geral/avatar-%.svg';
