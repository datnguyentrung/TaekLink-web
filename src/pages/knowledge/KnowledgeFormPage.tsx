import { useParams } from 'react-router-dom';
import { KnowledgeFormView } from '@/features/knowledge';

export default function KnowledgeFormPage() {
  const { formType = '' } = useParams<{ formType: string }>();
  return <KnowledgeFormView formType={formType} />;
}
