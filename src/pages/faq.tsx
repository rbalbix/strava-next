import SeoHead from '../components/SeoHead';
import PublicPageNav from '../components/PublicPageNav';
import styles from '../styles/pages/PublicPage.module.css';

export default function FaqPage() {
  return (
    <main className={styles.container} id='main-content' tabIndex={-1}>
      <SeoHead
        title='FAQ | GearLife'
        description='Perguntas frequentes sobre login com Strava, privacidade de dados, atualização das métricas e funcionamento do GearLife.'
        path='/faq'
      />
      <PublicPageNav />

      <article className={styles.content}>
        <h1>Perguntas frequentes</h1>

        <h2>O GearLife altera dados no meu Strava?</h2>
        <p>
          Não. O app usa dados para leitura e cálculo de estatísticas, sem
          publicar atividades automaticamente.
        </p>

        <h2>Com que frequência as métricas atualizam?</h2>
        <p>
          As métricas atualizam quando novas atividades são processadas e em
          eventos do webhook do Strava.
        </p>

        <h2>Como removo uma bike da lista de equipamentos?</h2>
        <p>
          O GearLife lista os equipamentos ativos do Strava e não tem um botão
          para ocultar uma bike. Quando não quiser que ela apareça, aposente-a
          na lista de Equipamentos do Strava: no site, abra{' '}
          <strong>Configurações → Meu equipamento</strong>, passe o mouse sobre
          a bike e escolha <strong>Aposentar</strong>. Na próxima atualização
          do painel, o cartão some do GearLife.
        </p>

        <h2>Como desconecto minha conta?</h2>
        <p>
          Revogando o acesso ao GearLife no painel de aplicações conectadas do
          Strava. O GearLife não oferece um botão de sair dentro do aplicativo:
          enquanto a autorização existir no Strava, a sessão permanece ativa no
          dispositivo por até 30 dias.
        </p>
        <p>
          Depois de revogar no Strava, a próxima atualização de dados encerra a
          sessão automaticamente. Em um dispositivo compartilhado, limpar os
          dados do site remove a sessão imediatamente.
        </p>

        <h2>Quais dados são usados?</h2>
        <p>
          Dados de perfil esportivo e atividades necessárias para cálculo de uso
          de equipamentos e componentes.
        </p>
      </article>
    </main>
  );
}
