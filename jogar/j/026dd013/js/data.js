// Dados da missão: dificuldade, vigias e rotas, falas, objetivos e dossiês.
import { PI } from './math.js';
const D = PI / 180;
// det: rapidez para notar; alc: até onde enxergam; pe: barulho do passo; corre: velocidade da perseguição; folego: segundos até cansar; chama: quantos vêm ajudar; max: quantos correm atrás ao mesmo tempo;
// perde: segundos sem ver até desistir; busca: quanto tempo procuram; pulsos, recarga e iscas: o que o jogador leva;
// espera: quanto cada vigia para nos pontos da ronda; fora: vigias que não aparecem nesta dificuldade
export const DIFF = {
  facil: { nome: 'Fácil', det: 0.36, alc: 0.84, pe: 0.38, corre: 0.80, folego: 6, chama: 1, max: 2, perde: 1.8, busca: 13, pulsos: 4, recarga: 10, iscas: 4, espera: 1.5, fora: [1, 6, 10, 12, 15] },
  normal: { nome: 'Normal', det: 0.72, corre: 1, folego: 8.5, chama: 2, max: 3, perde: 2.6, busca: 22, pulsos: 3, recarga: 15, iscas: 3, espera: 1.1 },
  dificil: { nome: 'Difícil', det: 1.10, alc: 1.05, corre: 1.08, folego: 13, chama: 3, max: 5, perde: 3.4, busca: 30, pulsos: 2, recarga: 22, iscas: 2, espera: 0.85 },
};
// rota: [x, z, espera, para onde olha em graus: 0 sul, 90 leste, 180 norte, -90 oeste]
// sem armas não há como tirar um vigia do caminho, então cada passagem estreita fica livre por alguns segundos em cada volta
export const VIGIAS = [
  { n: 'Falcão', k: 0, ini: 24, r: [[7.7, 41.5, 11, 95], [3.3, 42.7, 2.4, 10], [-4.6, 42.2, 3.5, -80], [3.3, 42.3, 0]] }, // começa olhando o lago, de costas para a passagem; ini: espera da primeira parada
  { n: 'Coruja', k: 1, t: 1, r: [[-11.6, 24.5, 6, 185], [-10.2, 32.5, 0], [-10.0, 38.4, 3, -70], [-10.2, 32.5, 0]] },
  { n: 'Rato', k: 0, fone: 1, r: [[-24.3, 17.6, 1e9, -90]] },
  { n: 'Ferrugem', k: 1, t: 1, r: [[-14.4, 7.5, 2.2, 160], [-13.0, -3.4, 2, 95], [-10.4, -10, 0], [-9.1, -19.5, 4, 175], [-10.4, -10, 0]] },
  { n: 'Bigode', k: 0, r: [[-22.8, -3.2, 3, 80], [-29.5, -5.6, 0], [-36.0, -6.6, 3.4, -90], [-29.5, -5.6, 0]] },
  { n: 'Tatu', k: 0, r: [[-57.2, -2.2, 2.5, -30], [-47.4, -7.8, 3, 180], [-39.8, -5.6, 5, 90], [-47.4, -7.8, 0]] },
  { n: 'Gralha', k: 1, t: 1, r: [[-38.6, -12.4, 3.6, 85], [-39.4, -22.4, 2.2, 170], [-50, -24.2, 1.6, 180], [-63.4, -19.4, 4, -90], [-50, -24.2, 0], [-39.4, -22.4, 0]] },
  { n: 'Muralha', k: 2, r: [[-50.4, -9.6, 5, 110], [-52.0, -4.6, 4, 15], [-46.6, -4.4, 5, 20]] },
  { n: 'Pardal', k: 0, r: [[-7.7, -43.2, 5, 0], [-5.0, -43.0, 4, 15], [-7.2, -50.8, 8, 180]] },
  { n: 'Ligeiro', k: 1, t: 1, r: [[-4.6, -53, 2.4, 60], [-4.4, -60, 0], [-3.4, -69.6, 5, 95], [-4.4, -60, 0]] },
  { n: 'Magrão', k: 0, r: [[1.4, -72.3, 4, -80], [16.8, -71.4, 2.6, 60], [22.0, -61.6, 0], [21.6, -53, 5, 10], [22.0, -61.6, 0]] },
  { n: 'Víbora', k: 2, r: [[16.6, -61.6, 6, -100], [22.9, -62.4, 5, 30]] },
  { n: 'Sombra', k: 1, t: 1, r: [[16.6, -46.4, 3, 175], [13, -38, 0], [5.5, -31, 2.4, 60], [-3.5, -25, 2, -100], [5.5, -31, 0], [13, -38, 0]] },
];
export const REFORCO = [{ n: 'Jota', k: 1, t: 1 }, { n: 'Navalha', k: 0, t: 0 }, { n: 'Bruto', k: 2, t: 0 }];
export const DRONE = [[19, 52], [13, 60], [5, 60.5], [-1, 53], [9, 49], [19, 40], [22, 30], [16, 36]];
export const FALAS = {
  curioso: ['Tem alguém aí?', 'Ouvi alguma coisa.', 'Que barulho foi esse?', 'Espera... tem coisa ali.'], investiga: ['Vou dar uma olhada.', 'Vou lá conferir.', 'Cobre aqui, já volto.'], nada: ['Deve ter sido um quati.', 'Nada. Esse mato me dá nos nervos.', 'Só capivara de novo.', 'Impressão minha.'],
  alerta: ['Ei! Parado aí!', 'Achei! Ele tá aqui!', 'Tem alguém no parque! Atrás dele!'], perdeu: ['Sumiu! Procurem!', 'Pra onde ele foi?', 'Espalhem, ele tá por perto!'], busca: ['Olha atrás das árvores!', 'Cuidado com o escuro.', 'Ele não foi longe.'], cansou: ['Peraí... cansei.', 'Ufa... que fôlego ele tem!'], pegou: ['Te peguei!', 'Achou que ia passar, né?', 'Acabou a brincadeira!'],
  luz: ['Quem apagou essa luz?', 'Ué, a lâmpada apagou?'], apagao: ['Acabou a luz! Lanternas!', 'O gerador caiu! Vai ver isso!'], pane: ['Ué, travou tudo aqui.', 'Esse rádio pifou de novo?', 'Alô? Alô? Não pega nada.'], voltou: ['Voltou. Que coisa esquisita.', 'Agora foi.'], semradio: ['Alô? Acho que acabou a bateria.', 'Meu rádio apagou. Depois eu troco a pilha.'],
  conversa: [['Rato', 'Sem sinal nesse buraco. Que beleza.'], ['Tatu', 'Olha o tamanho dessa locomotiva. Meu avô viajou numa dessas.'], ['Pardal', 'Por que esconder isso logo num jardim japonês?'], ['Falcão', 'Garoa, sapo e pedalinho. Plantão dos sonhos.']],
};
// o que muda na fala quando a missão é de manhã
export const FALAS_DIA = { nada: ['Deve ter sido um quati.', 'Nada. Esse mato me dá nos nervos.', 'Só cutia de novo.', 'Impressão minha.'], busca: ['Olha atrás das árvores!', 'Confere as moitas!', 'Ele não foi longe.'], apagao: ['O gerador caiu! Vai ver isso!', 'O rádio enfraqueceu! Confere o gerador!'], conversa: { 'Falcão': 'Sol, garça e pedalinho. Plantão dos sonhos.' } };
export const OBJ = [
  { t: 'Infiltre-se pelo píer dos pedalinhos', w: [-8.8, 0.9, 40.5], txt: 'INFILTRE-SE' },
  { t: 'Desligue o gerador na praça da Maria Fumaça', w: [-59.2, 1.3, -6.4], ty: 1, txt: 'CORTE A ENERGIA' },
  { t: 'Recupere o decodificador no gazebo do Jardim Japonês', w: [21.3, 1.4, -66], txt: 'RECUPERE O DECODIFICADOR' },
  { t: 'Saia pelo portal da Avenida São Paulo', w: [-76.5, 1.6, 7], ty: 1, txt: 'EXTRAÇÃO: PORTAL' },
];
// pontos de controle no meio do caminho de cada objetivo: [x, z]
export const PONTOS = { 1: [[-12.6, 21], [-14.0, 0], [-31.0, -4]], 2: [[-31.0, -4], [-10.6, -15.5], [-7.0, -38], [-2, -62]], 3: [[-2, -62], [-7.0, -38], [-10.6, -15.5], [-31.0, -4]] };
// fatos reais do parque, encontrados como papéis pela missão
export const DOSSIES = [
  { id: 'lago', p: [1.35, 1.16, 40.42], t: 'O lago é artificial', x: 'Ele nasceu do represamento do Córrego Moscados, cuja nascente fica dentro da própria mata do parque.' },
  { id: 'gruta', p: [-28.20, 0.79, 18.98], ty: 1, t: 'Gruta de Nossa Senhora Aparecida', x: 'Existe desde 1971, o mesmo ano em que o parque abriu ao público, e fica no meio da mata.' },
  { id: 'loco', p: [-55.6, 1.02, -3.5], ty: 1, t: 'Locomotiva 608, a Maria Fumaça', x: 'Baldwin a vapor, chegou em 31 de janeiro de 1954 para inaugurar a estação. Em 1973 foi levada ao parque por trilhos provisórios montados nas avenidas.' },
  { id: 'parque', p: [-11.72, 0.50, -5.8], ty: 1, t: 'Clube do Povo', x: 'O parque abriu em 10 de outubro de 1971 com esse apelido. São cerca de 47 hectares de Mata Atlântica no centro de Maringá.' },
  { id: 'jardim', p: [-0.95, 1.04, -74.9], t: 'Jardim Imperial Japonês', x: 'Criado em 1978, nos 70 anos da imigração, para receber os príncipes Akihito e Michiko. Foi reaberto em maio de 2026, após mais de quatro anos fechado.' },
];
export { D };
