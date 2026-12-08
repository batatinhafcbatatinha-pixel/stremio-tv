
const { parseDubbingTable, plainText, sameName, withDubbing } = require('../src/player/xray/dubbing');
const { isAnimation, isDubbedAudio } = require('../src/player/xray/useXray');

// An excerpt of the Dublagem Wiki's "Shrek" page: images, links, {{w}},
// cells merged over two rows and a row with only an image.
const SHREK = `{{Infobox de produção
|title1=Shrek
}}
{| class="wikitable-large"
! width="50" |Imagens
!Personagens
!Vozes Originais
!Dubladores
|-
| style="padding:0;" |[[Arquivo:SHK1Shrek.png|80px]]
|[[Shrek (personagem)|Shrek]]
|[[Mike Myers]]
|{{w|Bussunda}}
|-
| style="padding:0;" |[[Arquivo:SHK1Fiona.png|80px]]
| rowspan="2" |[[Princesa Fiona]]
| rowspan="2" |[[Cameron Diaz]]
| rowspan="2" |[[Fernanda Crispim]]
|-
| style="padding:0;" |[[Arquivo:SHK1FionaOgro.png|80px]]
|-
| style="padding:0;" |[[Arquivo:SHK1EspejoMágico.png|80px]]
|Espelho Mágico
| rowspan="2" |[[Chris Miller]]
|[[Márcio Simões]]
|-
| style="padding:0;" |[[Arquivo:SHK1Gepetto.png|80px]]
|Gepetto
|[[Miguel Rosenberg]]<ref>créditos</ref>
|-
| style="padding:0;" |[[Arquivo:X.png|80px]]
|Narrador || — || [[Ninguém]]
|}`;

describe('x-ray dubbing', () => {
    it('reads the dub table with merged cells', () => {
        expect(parseDubbingTable(SHREK)).toEqual([
            { character: 'Shrek', original: 'Mike Myers', dubber: 'Bussunda' },
            { character: 'Princesa Fiona', original: 'Cameron Diaz', dubber: 'Fernanda Crispim' },
            { character: 'Espelho Mágico', original: 'Chris Miller', dubber: 'Márcio Simões' },
            { character: 'Gepetto', original: 'Chris Miller', dubber: 'Miguel Rosenberg' },
            { character: 'Narrador', original: null, dubber: 'Ninguém' },
        ]);
    });

    it('ignores pages without a dub table', () => {
        expect(parseDubbingTable('{| class="wikitable"\n!Ano\n!Prêmio\n|-\n|2001\n|Oscar\n|}')).toEqual([]);
    });

    it('cleans wiki markup and compares names loosely', () => {
        expect(plainText("'''[[Mário Jorge Andrade|Mário Jorge]]'''<br>(1ª dublagem)")).toBe('Mário Jorge / (1ª dublagem)');
        expect(sameName('Cláudio Galvan', 'claudio galvan')).toBe(true);
        expect(sameName('Shrek', 'Shrek 2')).toBe(false);
    });

    it('adds the Brazilian voice to the cast and the characters it lacks', () => {
        const cast = [
            { actor: 'Mike Myers', character: 'Shrek (voice)', photo: 'p.jpg', guest: false },
            { actor: 'Someone Else', character: 'Guard', photo: null, guest: false },
        ];
        const roles = [
            { character: 'Shrek', original: 'Mike Myers', dubber: 'Bussunda' },
            { character: 'Burro', original: 'Eddie Murphy', dubber: 'Mário Jorge Andrade' },
        ];
        expect(withDubbing(cast, roles)).toEqual([
            { actor: 'Mike Myers', character: 'Shrek', photo: 'p.jpg', guest: false, dubber: 'Bussunda' },
            { actor: 'Someone Else', character: 'Guard', photo: null, guest: false },
            { actor: 'Eddie Murphy', character: 'Burro', photo: null, guest: false, dubber: 'Mário Jorge Andrade' },
        ]);
    });

    it('knows animation by the genre', () => {
        expect(isAnimation(['Comedy', 'Animation'])).toBe(true);
        expect(isAnimation(['Animação'])).toBe(true);
        expect(isAnimation(['Drama'])).toBe(false);
        expect(isAnimation(undefined)).toBe(false);
    });

    it('shows the dub only when the Portuguese audio is playing', () => {
        expect(isDubbedAudio('por', 'Movie 1080p')).toBe(true);
        expect(isDubbedAudio('pt-BR', null)).toBe(true);
        expect(isDubbedAudio('eng', 'Shrek DUBLADO 1080p')).toBe(false);
        expect(isDubbedAudio(null, 'Shrek 2001 1080p Dublado')).toBe(true);
        expect(isDubbedAudio('und', 'Shrek PT-BR 720p')).toBe(true);
        expect(isDubbedAudio(null, 'Shrek 1080p Legendado')).toBe(false);
        expect(isDubbedAudio(null, 'Shrek 1080p BluRay')).toBe(false);
    });
});
