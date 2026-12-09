import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_ROLE_KEY
);

async function createBucket() {
  const bucketName = 'pet-images';

  const { data, error } = await supabase.storage.createBucket(bucketName, {
    public: true,
    allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    fileSizeLimit: 5242880 // 5MB
  });

  if (error) {
    if (error.message.includes('already exists')) {
      console.log(`Bucket "${bucketName}" já existe`);
      return;
    }
    console.error('Erro ao criar bucket:', error.message);
    process.exit(1);
  }

  console.log(`Bucket "${bucketName}" criado com sucesso!`);

  // Política para permitir upload público (apenas usuários autenticados via RLS no app)
  // O RLS real é feito no código do servidor (requireAuth)
  const { error: policyError } = await supabase.storage.from(bucketName).createPolicy('authenticated_upload', {
    definition: 'auth.role() = \'authenticated\'',
    operation: 'INSERT'
  });

  if (policyError && !policyError.message.includes('already exists')) {
    console.warn('Aviso ao criar policy:', policyError.message);
  }

  console.log('Bucket pronto para uso.');
}

createBucket();