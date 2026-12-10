import Image from 'next/image';
import { FaMedapps } from 'react-icons/fa';
import styles from '../styles/components/InitialInfo.module.css';

export interface HowItWorksContentProps {
  showTopHeading?: boolean;
}

export default function HowItWorksContent({
  showTopHeading = true,
}: HowItWorksContentProps) {
  const BLUR_DATA_URL =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

  return (
    <>
      {/* h2 e não h1 (P3): o único contexto com esta heading é a modal,
          cujo título (h2 "Como funciona") vem ANTES no documento — h1
          após h2 quebrava a hierarquia. Na página /como-funciona a
          heading não é renderizada (showTopHeading={false}). */}
      {showTopHeading ? (
        <h2>
          Como usar o aplicativo para monitorar equipamentos usando as
          atividades do <span>Strava</span>
        </h2>
      ) : null}
      <div>
        Este passo a passo foi feito para ajudar a utilizar esse aplicativo, que
        permite monitorar a vida útil dos seus equipamentos registrados no
        Strava.
      </div>
      <h2>Passo 1: Acesso Inicial e Login</h2>
      <div>
        Ao abrir o aplicativo, você verá a página inicial do GearLife com o
        botão para entrar com o Strava. Ao clicar nele, o aplicativo te
        redireciona para a tela de login do Strava.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/login.png'
          alt='Tela inicial do aplicativo com botão de login via Strava'
          width={203}
          height={439}
          priority={true}
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 240px'
        />
      </div>
      <ol>
        <li>Clique em “Entrar com Strava” na página inicial.</li>
        <li>
          Você será redirecionado para a página de autenticação do Strava.
        </li>
        <li>
          Insira suas credenciais do Strava e autorize a conexão com o
          aplicativo.
        </li>
        <li>
          Após o login, você será levado à lista de equipamentos registrados no
          Strava.
        </li>
      </ol>
      <hr className={styles.divider} style={{ margin: 'auto' }} />
      <h2>Passo 2: Lista de Equipamentos</h2>
      <div>
        Após realizar o login, você será redirecionado para o painel principal
        que lista todos os seus equipamentos registrados no Strava.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/equipments.png'
          alt='Lista de Equipamentos'
          width={203}
          height={439}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 240px'
        />
      </div>
      <div>
        Cada cartão representa um equipamento com as seguintes informações:
      </div>
      <ul>
        <li>Nome do equipamento.</li>
        <li>Número total de atividades realizadas.</li>
        <li>Distância total percorrida (em quilômetros).</li>
        <li>Tempo total de uso (em horas).</li>
        <li>
          Para bicicletas, exibe a distância desde a última lubrificação da
          corrente.
        </li>
      </ul>
      <div>
        Se você não quiser que uma bike apareça nesta lista, aposente-a na
        lista de Equipamentos do Strava: no site, abra{' '}
        <strong>Configurações → Meu equipamento</strong>, passe o mouse sobre a
        bike e escolha <strong>Aposentar</strong>. Na próxima atualização do
        painel, o cartão some do GearLife.
      </div>
      <hr className={styles.divider} style={{ margin: 'auto' }} />
      <h2>Passo 3: Detalhes de um Equipamento</h2>
      <div>
        Ao clicar no cartão do equipamento, o aplicativo abre uma tela detalhada
        com todos os componentes e eventos registrados para o equipamento.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/components.png'
          alt='Detalhe do equipamento com a lista de componentes e eventos'
          width={203}
          height={439}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 240px'
        />
      </div>
      <div>Nesta tela, você verá:</div>
      <ul>
        <li>Data da atividade: Quando a manutenção foi realizada.</li>
        <li>Descrição da manutenção: Tipo de manutenção realizada.</li>
        <li>
          Distância acumulada: Distância percorrida desde a última manutenção.
        </li>
        <li>Tempo total: Tempo de uso desde a última manutenção.</li>
      </ul>
      <hr className={styles.divider} style={{ margin: 'auto' }} />
      <h3>Limites por Equipamento: km ou horas de pedalagem</h3>
      <div>
        Você pode definir um limite para cada componente do seu equipamento a
        partir da tela de detalhe do equipamento, em quilômetros ou em horas de
        pedalagem. A unidade é escolhida pelo próprio atleta no momento em que
        o limite é editado, no seletor ao lado do campo de valor — o GearLife
        não converte o valor de uma unidade para a outra. Em horas, o limite
        conta o tempo de pedalagem acumulado desde a última manutenção do
        componente; em quilômetros, a distância acumulada no mesmo período.
        Quando o consumo do componente atingir o limite definido, o aplicativo
        exibe um alerta logo após fazer login com o Strava com um resumo que
        lista os itens que precisam de atenção.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/threshold-screen.png'
          alt='Alerta exibido ao abrir o painel com os componentes que atingiram o limite'
          width={203}
          height={439}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 240px'
        />
      </div>
      <ol>
        <li>
          Acesse o detalhe do equipamento clicando no cartão correspondente.
        </li>
        <li>
          Na seção de componentes, escolha a unidade no seletor (km ou h),
          informe o valor e clique em “Salvar”. As setas do campo
          avançam de 100 em 100 km e de hora em hora; qualquer valor na unidade
          escolhida também pode ser digitado. Trocar a unidade mantém o que
          estiver digitado no campo, que passa a valer na unidade escolhida.
        </li>
        <div className={styles.screen}>
          <Image
            src='/images/threshold-editor.png'
            alt='Edição do limite de distância para um componente'
            width={203}
            height={439}
            loading='lazy'
            placeholder='blur'
            blurDataURL={BLUR_DATA_URL}
            sizes='(max-width: 480px) 90vw, 240px'
          />
        </div>
        <li>
          O limite é persistido e a barra de progresso será exibida em cada
          item, medindo o consumo na unidade escolhida: a distância acumulada
          do componente quando o limite é em km, ou o tempo de pedalagem
          acumulado desde a última manutenção quando o limite é em horas. A
          barra é calculada com base nesse consumo em relação ao limite
          definido. Se o consumo atingir ou ultrapassar o limite, a barra de
          progresso ficará{' '}
          <span className={styles.statusOverdue}>vermelha</span> para indicar
          que o componente precisa de atenção. Se a barra estiver
          <span className={styles.statusWarning}> amarela</span> significa que o
          componente está se aproximando do limite definido e pode precisar de
          manutenção em breve. Se a barra de progresso estiver{' '}
          <span className={styles.statusNormal}>verde</span>, significa que o
          componente ainda está dentro do limite definido e não requer
          manutenção imediata.
        </li>
        <div className={styles.screen}>
          <Image
            src='/images/threshold-progress-bar.png'
            alt='Barra de progresso indicando o status do componente em relação ao limite definido'
            width={203}
            height={439}
            loading='lazy'
            placeholder='blur'
            blurDataURL={BLUR_DATA_URL}
            sizes='(max-width: 480px) 90vw, 240px'
          />
        </div>
      </ol>
      <hr className={styles.divider} style={{ margin: 'auto' }} />
      <h3>Médias de uso</h3>
      <div>
        No menu lateral, acesse <strong>Médias de uso</strong> para ver os
        componentes e serviços de cada bicicleta, com os valores em quilômetros
        e horas de pedalagem.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/usage-averages.png'
          alt='Modal Médias de uso com as médias de cada componente em quilômetros e horas'
          width={320}
          height={400}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 320px'
        />
      </div>
      <p>
        As médias são calculadas com os valores de km e horas acumulados para o
        equipamento. As médias dos equipamentos que possuem apenas uma
        manutenção ficarão em branco.
      </p>
      <hr className={styles.divider} style={{ margin: 'auto' }} />
      <h2>Passo 4: Lista de Códigos dos Componentes</h2>
      <div>
        Para monitorar diferentes tipos de <span>componentes</span> do
        equipamento, você precisa adicionar o <span>código</span> correspondente
        no campo de <span>Observações Privadas</span> na atividade do Strava e
        incluir um <span>“*”</span> no título da atividade.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/strava-config.png'
          alt='Configuração na atividade'
          width={191}
          height={385}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 240px'
        />
      </div>
      <h3>Lista dos códigos dos componentes:</h3>
      <div>
        No app, esta lista abre pelo menu lateral, no item{' '}
        <FaMedapps aria-hidden='true' focusable='false' /> Componentes.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/component-list.png'
          alt='Lista de Códigos'
          width={203}
          height={448}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 240px'
        />
      </div>
      <hr className={styles.divider} style={{ margin: 'auto' }} />
      <h3>Observações:</h3>
      <div>
        O tema claro ou escuro é definido pela configuração do ambiente /
        navegador.
      </div>
      <div>
        <br />
        Para adicionar um ícone à tela de início do seu celular, clique no ícone
        em destaque, que fica no rodapé do navegador.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/tela-inicio-1.jpeg'
          alt='Ícone para tela início'
          width={285}
          height={87}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 320px'
        />
      </div>
      <div>
        E depois, nas opções que aparecem, clique em “Adicionar à Tela de
        Início”.
      </div>
      <div className={styles.screen}>
        <Image
          src='/images/tela-inicio-2.jpeg'
          alt='Ícone para tela início'
          width={295}
          height={54}
          loading='lazy'
          placeholder='blur'
          blurDataURL={BLUR_DATA_URL}
          sizes='(max-width: 480px) 90vw, 320px'
        />
      </div>
    </>
  );
}
