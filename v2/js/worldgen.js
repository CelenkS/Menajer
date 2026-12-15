/* Menajer — kurgusal dünya üreticisi.
   Ülkeler ve şehirler gerçek; kulüpler, oyuncular, teknik direktörler ve stadyumlar her kariyerde tohumdan (seed) yeniden üretilir.
   Aynı tohum her zaman aynı dünyayı verir: kayıt dosyası yalnızca değişen bilgileri tutar. */
(function (G) {
'use strict';
const E = G.Engine;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

// ---------- isim havuzları (uyruk grubu) ----------
const S_ = s => s.split(' ').map(x => x.replace(/_/g, ' '));
const POOLS = {
  TR: { n:'Türkiye', f:S_('Ahmet Mehmet Mustafa Emre Burak Can Kaan Arda Kerem Yusuf Eren Berk Mert Onur Serkan Hakan Oğuz Furkan Enes Batuhan Umut Cenk Barış Doğukan Alper Taha Efe Ömer Halil Sinan Tolga Volkan Emirhan Yiğit Selim Recep Bora Deniz Kutay Atakan Egemen Ozan Koray Tuna Alp Cihan Berkay Yunus Erkan Görkan Sefa Abdülkadir İsmail Musa Rıdvan Tarık Uğur Ferhat Gökhan Kadir Okan Orkun'),
    l:S_('Yılmaz Kaya Demir Şahin Çelik Yıldız Yıldırım Öztürk Aydın Özdemir Arslan Doğan Kılıç Aslan Çetin Kara Koç Kurt Özkan Şimşek Polat Korkmaz Erdoğan Güneş Bulut Tekin Aksoy Avcı Tunç Uçar Ateş Keskin Eren Balcı Sarı Akın Karaca Durmaz Turan Bozkurt Altun Erol Tosun Güler Ekinci Tuncer Coşkun Akbulut Sezer Kalkan Toprak Bayram Uysal Gündoğdu Karabulut Ergün Yavuz Duman Ünal Sevim Akgül Taşkın Önder Çakır Bilgin Varol')},
  GB: { n:'England', f:S_('James Jack Harry Oliver Charlie George Thomas Joe Lewis Ben Sam Daniel Luke Ryan Adam Callum Kieran Josh Liam Connor Jordan Tom Alfie Max Jake Ethan Owen Matt Reece Kyle Archie Freddie Louis Toby Rhys Dylan Jamie Ashley Nathan Aaron Billy Morgan Elliot Harvey Jayden Tyler Marcus Rory Finley'),
    l:S_('Smith Jones Taylor Brown Williams Wilson Johnson Davies Robinson Wright Thompson Evans Walker White Roberts Green Hall Wood Jackson Clarke Hughes Edwards Harris Lewis Turner Hill Moore Cooper Ward Morris King Baker Harrison Morgan Allen Price Bennett Shaw Mills Fletcher Lawson Barnes Holmes Palmer Cole Grant Pearce Marsh Dawson Barker Holt Stone Lane Webb Burton Chambers Reid Hayes Fox Bates Spencer Gibbs Rowe Pope Dixon Hart Kemp Fowler Booth Nash Lowe')},
  ES: { n:'Spain', f:S_('Pablo Álvaro Sergio Javier Daniel Adrián Carlos Iván Rubén Raúl Alejandro Diego Marcos Hugo Mario Jorge Víctor Alberto Unai Iker Aitor Borja Óscar Nacho Dani Gonzalo Íñigo Mikel Asier Fran Rodrigo Manu Samu Héctor Jaime Gorka Andrés Ángel Josué Pedro'),
    l:S_('García Fernández González Rodríguez López Martínez Sánchez Pérez Gómez Martín Jiménez Ruiz Hernández Díaz Moreno Álvarez Muñoz Romero Alonso Gutiérrez Navarro Torres Domínguez Vázquez Ramos Gil Ramírez Serrano Blanco Molina Morales Suárez Ortega Delgado Castro Ortiz Rubio Marín Sanz Iglesias Medina Garrido Cortés Castillo Santos Lozano Guerrero Cano Prieto Méndez Cruz Calvo Gallego Vidal León Herrera Márquez Peña Flores Cabrera Campos Vega Fuentes Carrasco Diez Aguirre Echeverría Arrieta Zubiri Larrañaga Etxeberria')},
  LA: { n:'Argentina', f:S_('Juan Santiago Matías Nicolás Facundo Lautaro Franco Agustín Thiago Tomás Gonzalo Ezequiel Leandro Maximiliano Joaquín Lucas Emiliano Cristian Brian Gastón Ramiro Valentín Bruno Luciano Kevin Jonathan Andrés Sebastián Felipe Alexis Rodrigo Germán Mauricio Esteban Wilmer Yeison Jhon Héctor Raúl Alan'),
    l:S_('González Rodríguez Gómez Fernández López Díaz Martínez Pérez Romero Sosa Álvarez Torres Ruiz Ramírez Flores Acosta Benítez Medina Suárez Herrera Aguirre Giménez Gutiérrez Pereyra Molina Castro Ortiz Silva Núñez Rojas Cabrera Ríos Vera Ledesma Paz Correa Quintero Cardona Mosquera Valencia Zapata Arias Ocampo Mendoza Salazar Vargas Cuello Barrios Ojeda Villalba Domínguez Espinoza Ibarra Cárdenas Montoya')},
  BR: { n:'Brazil', f:S_('Gabriel Lucas Matheus Pedro Guilherme Rafael Felipe Bruno Gustavo Vinícius Rodrigo Leonardo Thiago Diego Caio Igor Vitor Murilo Arthur Kaio Wesley Douglas Everton Renan Danilo Fabrício Marcos Hugo Luan Yuri Wallace Willian Endrick Rodrygo Jefferson Anderson Alisson Ederson Talles Kauã'),
    l:S_('Silva Santos Oliveira Souza Rodrigues Ferreira Alves Pereira Lima Gomes Costa Ribeiro Martins Carvalho Almeida Lopes Soares Fernandes Vieira Barbosa Rocha Dias Nascimento Andrade Moreira Nunes Marques Machado Mendes Freitas Cardoso Ramos Gonçalves Santana Teixeira Araújo Pinto Moura Cavalcanti Batista Campos Farias Monteiro Brandão Correia Paiva Xavier Toledo Bezerra')},
  PT: { n:'Portugal', f:S_('João Tiago Diogo Rúben Bruno André Gonçalo Rafael Nuno Ricardo Miguel Francisco Rodrigo Pedro Hugo Vítor Fábio Daniel Luís Duarte Martim Afonso Simão Henrique Tomás Bernardo Gil Renato Sérgio'),
    l:S_('Silva Santos Ferreira Pereira Oliveira Costa Rodrigues Martins Jesus Sousa Fernandes Gonçalves Gomes Lopes Marques Alves Almeida Ribeiro Pinto Carvalho Teixeira Moreira Correia Mendes Nunes Soares Vieira Monteiro Cardoso Rocha Neves Coelho Cruz Cunha Pires Ramos Reis Simões Antunes Matos Fonseca Morais Borges Tavares Leite Semedo Varela')},
  IT: { n:'Italy', f:S_('Luca Marco Andrea Matteo Lorenzo Alessandro Davide Simone Federico Riccardo Francesco Gabriele Nicolò Tommaso Filippo Giacomo Leonardo Stefano Pietro Daniele Mattia Emanuele Michele Antonio Samuele Christian Manuel Edoardo Alessio Giorgio Cristiano Diego Valerio Salvatore Raffaele'),
    l:S_('Rossi Russo Ferrari Esposito Bianchi Romano Colombo Ricci Marino Greco Bruno Gallo Conti De_Luca Mancini Costa Giordano Rizzo Lombardi Moretti Barbieri Fontana Santoro Mariani Rinaldi Caruso Ferrara Galli Martini Leone Longo Gentile Martinelli Vitale Lombardo Serra Coppola De_Santis D\'Angelo Marchetti Parisi Villa Conte Ferraro Ferri Fabbri Bianco Marini Grasso Valentini Messina Sala De_Angelis Gatti Pellegrini Palumbo Sanna Farina Rizzi Monti Cattaneo Morelli Amato Silvestri Mazza Testa')},
  DE: { n:'Germany', f:S_('Lukas Leon Jonas Felix Maximilian Paul Niklas Tim Jan Finn Moritz Luca Julian Tobias Florian Marcel Kevin Dennis Philipp Fabian Nico Simon David Marvin Robin Jannik Lennart Malte Henrik Benedikt Sebastian Kai Timo Dominik Patrick Christoph Mats Joshua Elias Noah'),
    l:S_('Müller Schmidt Schneider Fischer Weber Meyer Wagner Becker Schulz Hoffmann Schäfer Koch Bauer Richter Klein Wolf Schröder Neumann Schwarz Zimmermann Braun Krüger Hofmann Hartmann Lange Schmitt Werner Schmitz Krause Meier Lehmann Schmid Schulze Maier Köhler Herrmann König Walter Mayer Huber Kaiser Fuchs Peters Lang Scholz Möller Weiß Jung Hahn Vogel Friedrich Keller Günther Frank Berger Winkler Roth Beck Lorenz Baumann Franke Albrecht Ludwig Winter Simon Kraus Vogt Stein Jäger Otto Sommer Brandt Haas')},
  FR: { n:'France', f:S_('Lucas Hugo Théo Nathan Louis Enzo Maxime Thomas Antoine Clément Romain Julien Mathis Yanis Kylian Alexis Bastien Quentin Adrien Florian Rayan Moussa Samuel Kevin Jordan Mathéo Valentin Benjamin Corentin Loïc Ibrahima Mamadou Ousmane Wesley Dylan Killian Evan Noah Axel Malo'),
    l:S_('Martin Bernard Dubois Thomas Robert Richard Petit Durand Leroy Moreau Simon Laurent Lefebvre Michel Garcia David Bertrand Roux Vincent Fournier Morel Girard André Lefèvre Mercier Dupont Lambert Bonnet François Martinez Legrand Garnier Faure Rousseau Blanc Guérin Muller Henry Roussel Nicolas Perrin Morin Mathieu Clément Gauthier Dumont Lopez Fontaine Chevalier Robin Masson Sanchez Gérard Nguyen Boyer Denis Lemaire Duval Joly Gautier Roger Roche Roy Noël Meyer Lucas Meunier Jean Perez Marchand Diallo Traoré Koné Camara Cissé Sylla Bamba')},
  NL: { n:'Netherlands', f:S_('Daan Sem Thijs Lars Bram Jesse Ruben Luuk Stijn Sven Jens Milan Niels Tim Bas Joey Kevin Dani Jordy Rick Wout Teun Jurriën Quinten Mees Gijs Siem Floris Joris Ryan Jayden Xavi Tijjani Calvin Lutsharel'),
    l:S_('de_Jong Jansen de_Vries van_den_Berg van_Dijk Bakker Janssen Visser Smit Meijer de_Boer Mulder de_Groot Bos Vos Peters Hendriks van_Leeuwen Dekker Brouwer de_Wit Dijkstra Smits de_Graaf van_der_Meer van_der_Linden Kok Jacobs de_Haan Vermeulen van_den_Heuvel van_der_Veen van_den_Broek de_Bruijn de_Bruin van_der_Heijden Schouten van_Beek Willems van_Vliet van_de_Ven Hoekstra Maas Verhoeven Koster Prins Blom Huisman Peeters')},
  BE: { n:'Belgium', f:S_('Arthur Louis Jules Victor Mathis Noah Lucas Thibault Wout Arne Senne Lander Jarne Brecht Maxime Romain Cédric Jérémy Dries Yari Amadou Hugo Tibo Robbe Kobe'),
    l:S_('Peeters Janssens Maes Jacobs Mertens Willems Claes Goossens Wouters De_Smet Dubois Lambert Dupont Martens Vermeulen Hermans Pauwels Leclercq Michiels Desmet Van_Damme De_Clercq Lemmens Coppens Vandenberghe Declercq Verstraete Dewaele Lejeune Renard')},
  NO: { n:'Sweden', f:S_('Erik Lars Anders Johan Oscar William Lucas Elias Hugo Oliver Axel Filip Viktor Emil Isak Jonas Magnus Mathias Sander Kristoffer Henrik Rasmus Mikkel Jesper Nikolaj Andreas Fredrik Sebastian Alexander Gustav Ludvig Kasper Tobias Mads Jakob Thomas Eirik Sindre'),
    l:S_('Andersson Johansson Karlsson Nilsson Eriksson Larsson Olsson Persson Svensson Gustafsson Pettersson Jonsson Lindberg Lindqvist Berg Hansen Johansen Olsen Larsen Andersen Pedersen Nielsen Kristiansen Jensen Haugen Halvorsen Solberg Bakke Dahl Lund Holm Strand Sørensen Rasmussen Christensen Poulsen Madsen Møller Kjær Lindström Sandberg Ekström Holmberg Bergström Nyström Virtanen Korhonen Jónsson Sigurðsson')},
  PL: { n:'Poland', f:S_('Jakub Kacper Szymon Mateusz Bartosz Michał Kamil Patryk Dawid Paweł Tomasz Krzysztof Łukasz Piotr Adrian Damian Rafał Wojciech Marcin Filip Oskar Hubert Igor Maciej Sebastian'),
    l:S_('Nowak Kowalski Wiśniewski Wójcik Kowalczyk Kamiński Lewandowski Zieliński Szymański Woźniak Dąbrowski Kozłowski Jankowski Mazur Kwiatkowski Krawczyk Piotrowski Grabowski Nowakowski Pawłowski Michalski Nowicki Adamczyk Dudek Zając Wieczorek Jabłoński Król Majewski Olszewski Jaworski Wróbel Malinowski Pawlak Witkowski Walczak Stępień Górski Rutkowski Michalak Sikora')},
  CZ: { n:'Czech Republic', f:S_('Jan Jakub Tomáš David Adam Matěj Lukáš Ondřej Vojtěch Filip Martin Petr Michal Daniel Patrik Marek Dominik Šimon Pavel Radek Václav Roman Libor Milan Peter'),
    l:S_('Novák Svoboda Novotný Dvořák Černý Procházka Kučera Veselý Horák Němec Pokorný Marek Pospíšil Hájek Jelínek Král Růžička Beneš Fiala Sedláček Doležal Zeman Kolář Navrátil Čermák Vaněk Urban Blažek Kříž Kovács Horváth Tóth Varga Szabó Baláž')},
  YU: { n:'Serbia', f:S_('Nikola Luka Marko Stefan Lazar Filip Aleksandar Miloš Dušan Nemanja Uroš Vladimir Ivan Petar Josip Ante Mateo Mario Dario Domagoj Bruno Luka Matej Edin Amir Haris Emir Dejan Zoran Goran Srđan Vuk Andrej Bojan'),
    l:S_('Jovanović Petrović Nikolić Marković Đorđević Stojanović Ilić Stanković Pavlović Milošević Popović Kovačević Babić Marić Horvat Knežević Jurić Vuković Perić Matić Tomić Pavić Božić Šarić Begić Hodžić Mehmedović Hadžić Delić Radić Lukić Simić Mitrović Vidović Kralj Brozović Barišić Grgić Rakić')},
  RU: { n:'Russia', f:S_('Aleksandr Dmitri Maksim Sergei Andrei Aleksei Artyom Ilya Kirill Mikhail Nikita Matvei Roman Yegor Ivan Denis Pavel Vladislav Oleksandr Mykola Andriy Taras Bohdan Yuriy Vitaliy Danylo Daniil Anton'),
    l:S_('Ivanov Smirnov Kuznetsov Popov Vasiliev Petrov Sokolov Mikhailov Novikov Fedorov Morozov Volkov Alekseev Lebedev Semenov Egorov Pavlov Kozlov Stepanov Nikolaev Orlov Makarov Zakharov Zaitsev Solovyov Borisov Kovalenko Bondarenko Tkachenko Shevchenko Kravchenko Oliynyk Melnyk Boyko Moroz Lysenko Rudenko Marchenko Savchenko')},
  RO: { n:'Romania', f:S_('Andrei Alexandru Ionuț Mihai Florin Cristian Răzvan Gabriel Adrian Bogdan Ștefan Vlad Darius Denis Marius Claudiu Cosmin Daniel Robert Sorin Nicolae Valentin Alin Ovidiu Tudor'),
    l:S_('Popescu Ionescu Popa Pop Radu Dumitru Stoica Stan Gheorghe Matei Ciobanu Rusu Munteanu Constantin Moldovan Mihai Florea Lazăr Dinu Toma Marin Ene Barbu Nistor Tudor Ilie Cristea Neagu Sandu Dobre Manea Mocanu Dragomir Coman Olaru Moraru')},
  GR: { n:'Greece', f:S_('Giorgos Dimitris Nikos Kostas Giannis Christos Panagiotis Vasilis Thanasis Michalis Stelios Manolis Lefteris Andreas Petros Alexandros Sotiris Fotis Tasos Kyriakos Antonis Spyros Pantelis'),
    l:S_('Papadopoulos Papadakis Georgiou Nikolaou Konstantinou Karagiannis Vlachos Antoniou Ioannou Dimitriou Papageorgiou Oikonomou Makris Christodoulou Pappas Athanasiou Mavridis Alexiou Petridis Lazaridis Kostopoulos Siopis Kontos Tsimikas Fortounis Galanis Samaras Zervas Karras Tzavellas')},
  JP: { n:'Japan', f:S_('Haruto Yuto Sota Yuki Hayato Ren Kaito Riku Takumi Daiki Shota Kenta Ryota Yusuke Kazuki Shun Tatsuya Koki Keita Takuma Hiroki Yuma Kota Naoki Ayumu Ritsu Kaoru Wataru Junya Daichi'),
    l:S_('Sato Suzuki Takahashi Tanaka Watanabe Ito Yamamoto Nakamura Kobayashi Kato Yoshida Yamada Sasaki Yamaguchi Matsumoto Inoue Kimura Hayashi Shimizu Yamazaki Mori Abe Ikeda Hashimoto Ishikawa Ogawa Okada Goto Hasegawa Murakami Kondo Ishii Sakamoto Endo Aoki Fujii Nishimura Fukuda Ota Miura Okamoto Matsuda Nakagawa Harada Ono Tamura Takeuchi Kaneko Wada Nakano')},
  KR: { n:'Korea, South', f:S_('Min-jun Seo-jun Do-yun Ji-ho Ha-jun Joon-woo Hyun-woo Ji-hoon Sung-min Dong-hyun Jae-won Tae-hee Woo-jin Seung-ho Kyung-min Young-woo Sang-ho Jin-su Hee-chan Kang-in Gue-sung In-beom'),
    l:S_('Kim Lee Park Choi Jung Kang Cho Yoon Jang Lim Han Oh Seo Shin Kwon Hwang Ahn Song Jeon Hong Yoo Ko Moon Yang Son Bae Baek Heo Nam')},
  AR: { n:'Saudi Arabia', f:S_('Mohammed Abdullah Abdulrahman Fahad Faisal Khalid Saleh Saud Sultan Turki Nawaf Yasser Hassan Ali Omar Hamza Youssef Ayoub Achraf Sofiane Riyad Ismael Amine Bilal Karim Mehdi Nabil Walid Anas Zakaria Hakim Said Mahmoud Ahmed'),
    l:S_('Al-Harbi Al-Otaibi Al-Ghamdi Al-Qahtani Al-Shehri Al-Dosari Al-Zahrani Al-Mutairi Al-Anazi Al-Shahrani Al-Malki Al-Johani Al-Amri Al-Faraj Al-Buraikan Benali Haddad Mansouri Bouzid Belkacem Rahmani Ziani Amrani El_Idrissi Bennani Alaoui Tahiri Saidi Mahrez Hamdi Trabelsi Jaziri Saleh Mostafa Fathy Hegazi')},
  AF: { n:'Nigeria', f:S_('Victor Samuel Emmanuel Ibrahim Moses Kelechi Ademola Wilfred Joseph Daniel Abdul Mohammed Kwame Kofi Yaw Thomas Jordan Sadio Ismaïla Pape Cheikh Idrissa Moussa Amadou Seko Sébastien Franck Serge Wilfried Yves Boubacar Lamine Bakary Nicolas Eric André Karl Bryan Christian'),
    l:S_('Okafor Okonkwo Adeyemi Nwankwo Eze Obi Musa Bello Iwobi Onuachu Osei Mensah Boateng Asamoah Owusu Appiah Agyemang Ayew Kudus Diallo Sarr Ndiaye Gueye Diouf Mendy Kouyaté Diatta Niang Koné Kouassi Bailly Zaha Gradel Traoré Keita Sissoko Coulibaly Touré Doumbia Mbeumo Toko_Ekambi Onana Anguissa Aboubakar Bamba Fofana')},
  AL: { n:'Albania', f:S_('Arbër Ardit Besart Blerim Dardan Elbasan Endrit Ermal Erion Flamur Granit Ilir Kastriot Klodian Lorik Milot Rei Valon Xhelal Arlind'),
    l:S_('Hoxha Krasniqi Berisha Gashi Shala Morina Kelmendi Bytyqi Rexhepi Ahmeti Hasani Shehu Kastrati Basha Xhaka Gjasula Muriqi Rrahmani Asllani Broja')},
};
// uyruk → isim havuzu
const NAT_POOL = {};
const natMap = (key, list) => list.forEach(n => NAT_POOL[n] = key);
natMap('TR', ['Türkiye']); natMap('GB', ['England', 'Scotland', 'Wales', 'Ireland', 'Northern Ireland', 'United States', 'Canada', 'Australia', 'New Zealand', 'Jamaica']);
natMap('ES', ['Spain']); natMap('LA', ['Argentina', 'Uruguay', 'Colombia', 'Mexico', 'Paraguay', 'Chile', 'Ecuador', 'Venezuela', 'Peru', 'Costa Rica', 'Panama', 'Honduras']);
natMap('BR', ['Brazil']); natMap('PT', ['Portugal', 'Angola', 'Cape Verde', 'Guinea-Bissau']); natMap('IT', ['Italy']); natMap('DE', ['Germany', 'Austria', 'Switzerland']);
natMap('FR', ['France']); natMap('NL', ['Netherlands', 'Suriname', 'Curacao']); natMap('BE', ['Belgium']); natMap('NO', ['Sweden', 'Norway', 'Denmark', 'Iceland', 'Finland']);
natMap('PL', ['Poland']); natMap('CZ', ['Czech Republic', 'Slovakia', 'Hungary']); natMap('YU', ['Serbia', 'Croatia', 'Bosnia-Herzegovina', 'Montenegro', 'Slovenia', 'North Macedonia', 'Bulgaria']);
natMap('RU', ['Russia', 'Ukraine', 'Georgia']); natMap('RO', ['Romania', 'Moldova']); natMap('GR', ['Greece', 'Cyprus']); natMap('JP', ['Japan']); natMap('KR', ['Korea, South']);
natMap('AR', ['Saudi Arabia', 'Morocco', 'Algeria', 'Tunisia', 'Egypt', 'Iraq']); natMap('AF', ['Nigeria', 'Ghana', 'Senegal', "Cote d'Ivoire", 'Mali', 'Cameroon', 'Guinea', 'DR Congo', 'The Gambia', 'Burkina Faso', 'Togo']);
natMap('AL', ['Albania', 'Kosovo']);
const poolOf = nat => POOLS[NAT_POOL[nat]] || POOLS.GB;

// ---------- şehirler (ülke) ve kulüp adı kalıpları ----------
// İlk sıradaki şehirler büyük şehirlerdir: güçlü kulüpler çoğunlukla bunlardan çıkar.
const CITIES = {
  TR: 'İstanbul Ankara İzmir Bursa Antalya Adana Konya Gaziantep Kayseri Mersin Eskişehir Diyarbakır Samsun Trabzon Denizli Malatya Erzurum Sakarya Kocaeli Manisa Balıkesir Hatay Aydın Tekirdağ Muğla Van Elazığ Sivas Ordu Rize Zonguldak Çorum Afyon Kütahya Uşak Isparta Bolu Düzce Giresun Tokat Amasya Kastamonu Edirne Çanakkale Kırklareli Yalova Karaman Aksaray Niğde Nevşehir Bandırma Ödemiş Tarsus Alanya Fethiye Bodrum İnegöl Ereğli Silivri Gebze',
  GB: 'London Manchester Birmingham Liverpool Leeds Newcastle Sheffield Bristol Nottingham Leicester Southampton Portsmouth Coventry Hull Plymouth Derby Stoke Wolverhampton Sunderland Reading Norwich Ipswich Brighton Bradford Middlesbrough Preston Blackburn Bolton Oxford Cambridge Swindon Exeter Luton Northampton Peterborough Gillingham Lincoln Carlisle Doncaster Barnsley Rotherham Huddersfield Wigan Burnley Chester York Bath Gloucester Cheltenham Shrewsbury Crewe Stockport Walsall Wycombe Colchester Chelmsford Worcester Hereford Darlington Hartlepool Grimsby Scunthorpe Mansfield Chesterfield Torquay Bournemouth Salisbury Yeovil Kidderminster Telford Macclesfield Southport Blackpool Lancaster Harrogate Solihull Maidstone Dover Canterbury Eastbourne Hastings Guildford Woking Slough',
  SC: 'Glasgow Edinburgh Aberdeen Dundee Inverness Perth Stirling Kilmarnock Motherwell Paisley Ayr Falkirk Dunfermline Livingston Hamilton Greenock Dumfries Kirkcaldy Arbroath Montrose Elgin Peterhead Airdrie Cumbernauld',
  ES: 'Madrid Barcelona Valencia Sevilla Zaragoza Málaga Murcia Palma Bilbao Alicante Córdoba Valladolid Vigo Gijón Granada Oviedo Santander Pamplona Almería Cádiz Huelva Salamanca Logroño Badajoz Burgos León Tarragona Castellón Albacete Jaén Lleida Cartagena Elche Girona Lugo Ourense Ferrol Marbella Algeciras Ponferrada Talavera Mérida Cáceres Toledo Guadalajara Segovia Soria Huesca Teruel Cuenca Ávila Zamora Palencia Linares Lorca',
  IT: 'Roma Milano Napoli Torino Palermo Genova Bologna Firenze Bari Catania Venezia Verona Messina Padova Trieste Brescia Parma Taranto Prato Modena Reggio Perugia Livorno Ravenna Cagliari Foggia Rimini Salerno Ferrara Sassari Latina Monza Bergamo Pescara Vicenza Trento Novara Piacenza Ancona Udine Arezzo Lecce Pisa Siena Como Lucca Cremona Avellino Catanzaro Cosenza Potenza Alessandria Mantova Pistoia Grosseto Viterbo Terni Varese Lecco',
  DE: 'Berlin Hamburg München Köln Frankfurt Stuttgart Düsseldorf Leipzig Dortmund Essen Bremen Dresden Hannover Nürnberg Duisburg Bochum Wuppertal Bielefeld Bonn Münster Mannheim Karlsruhe Augsburg Wiesbaden Gelsenkirchen Aachen Kiel Chemnitz Magdeburg Freiburg Krefeld Lübeck Oberhausen Erfurt Mainz Rostock Kassel Halle Saarbrücken Potsdam Oldenburg Osnabrück Heidelberg Darmstadt Regensburg Ingolstadt Würzburg Wolfsburg Ulm Paderborn Jena Cottbus Zwickau Siegen Koblenz Trier',
  FR: 'Paris Marseille Lyon Toulouse Nice Nantes Strasbourg Montpellier Bordeaux Lille Rennes Reims Toulon Grenoble Dijon Angers Nîmes Clermont Brest Tours Amiens Limoges Metz Besançon Perpignan Orléans Rouen Caen Nancy Avignon Poitiers Pau Lorient Valenciennes Troyes Ajaccio Bastia Laval Niort Sochaux Le Havre Annecy Chambéry Dunkerque Boulogne Cholet Vannes Quimper Béziers Bourges',
  PO: 'Lisboa Porto Braga Coimbra Funchal Setúbal Aveiro Faro Guimarães Viseu Leiria Évora Barcelos Famalicão Chaves Vizela Arouca Estoril Portimão Covilhã Penafiel Tondela Feirense Mafra Torres Olhão Beja Viana Bragança Santarém Amarante Felgueiras',
  NL: 'Amsterdam Rotterdam Den_Haag Utrecht Eindhoven Groningen Tilburg Almere Breda Nijmegen Enschede Haarlem Arnhem Zaandam Amersfoort Apeldoorn Zwolle Leeuwarden Maastricht Dordrecht Leiden Venlo Deventer Alkmaar Heerenveen Emmen Helmond Oss Den Bosch Sittard Kerkrade Waalwijk Volendam Velsen',
  BE: 'Brussel Antwerpen Gent Charleroi Luik Brugge Namen Leuven Bergen Mechelen Aalst Kortrijk Hasselt Oostende Genk Sint-Truiden Waregem Lokeren Moeskroen Westerlo Lommel Seraing Eupen Beveren Roeselare Tubize Virton Deinze',
  DK: 'København Aarhus Odense Aalborg Esbjerg Randers Kolding Horsens Vejle Silkeborg Herning Roskilde Næstved Viborg Fredericia Hillerød Lyngby Brøndby Hobro Helsingør',
  NO: 'Oslo Bergen Trondheim Stavanger Drammen Fredrikstad Kristiansand Sandnes Tromsø Sarpsborg Skien Ålesund Sandefjord Haugesund Tønsberg Moss Bodø Arendal Hamar Larvik Halden Lillehammer Molde Kongsvinger',
  SE: 'Stockholm Göteborg Malmö Uppsala Västerås Örebro Linköping Helsingborg Jönköping Norrköping Lund Umeå Gävle Borås Södertälje Eskilstuna Halmstad Växjö Karlstad Sundsvall Östersund Trelleborg Kalmar Falkenberg Varberg',
  PL: 'Warszawa Kraków Łódź Wrocław Poznań Gdańsk Szczecin Bydgoszcz Lublin Białystok Katowice Gdynia Częstochowa Radom Toruń Kielce Rzeszów Gliwice Zabrze Olsztyn Bielsko Bytom Opole Płock Tychy Legnica Lubin Mielec Sosnowiec Chorzów',
  TS: 'Praha Brno Ostrava Plzeň Liberec Olomouc Budějovice Hradec Ústí Pardubice Zlín Havířov Kladno Most Opava Frýdek Karviná Jihlava Teplice Prostějov Jablonec Mladá_Boleslav',
  A1: 'Wien Graz Linz Salzburg Innsbruck Klagenfurt Villach Wels Sankt_Pölten Dornbirn Steyr Wiener_Neustadt Leoben Krems Bregenz Wolfsberg Ried Hartberg Altach Lustenau',
  C1: 'Zürich Genf Basel Lausanne Bern Winterthur Luzern St._Gallen Lugano Biel Thun Schaffhausen Aarau Sion Neuchâtel Yverdon Chur Wil Bellinzona Kriens',
  GR: 'Athína Thessaloníki Pátra Irákleio Lárisa Vólos Ioánnina Kavála Chaniá Xánthi Kalamáta Tríkala Serres Lamía Kozáni Kateríni Véroia Drama Agrínio Rhodes',
  RU: 'Moskva Sankt-Peterburg Novosibirsk Yekaterinburg Kazan Nizhny_Novgorod Chelyabinsk Samara Omsk Rostov Ufa Krasnoyarsk Voronezh Perm Volgograd Krasnodar Saratov Tyumen Tolyatti Izhevsk Yaroslavl Orenburg Tula Sochi',
  UKR: 'Kyiv Kharkiv Odesa Dnipro Lviv Zaporizhzhia Kryvyi_Rih Mykolaiv Vinnytsia Poltava Chernihiv Cherkasy Sumy Zhytomyr Rivne Ivano-Frankivsk Ternopil Lutsk Uzhhorod Kropyvnytskyi Kremenchuk Oleksandriia',
  SER: 'Beograd Novi_Sad Niš Kragujevac Subotica Zrenjanin Pančevo Čačak Kraljevo Novi_Pazar Smederevo Leskovac Valjevo Kruševac Vranje Šabac Užice Sombor Požarevac Pirot Zaječar Kikinda',
  KR: 'Zagreb Split Rijeka Osijek Zadar Pula Slavonski_Brod Karlovac Varaždin Šibenik Sisak Vinkovci Velika_Gorica Dubrovnik Koprivnica Bjelovar',
  RO: 'Bucureşti Cluj Timişoara Iaşi Constanţa Craiova Braşov Galaţi Ploieşti Oradea Brăila Arad Piteşti Sibiu Bacău Târgu_Mureş Baia_Mare Buzău Botoşani Satu_Mare Suceava Hunedoara Mediaş Voluntari',
  SA: 'Riyadh Jeddah Mecca Medina Dammam Taif Tabuk Buraidah Khobar Abha Khamis Hail Najran Jubail Al-Ahsa Yanbu Jazan Unaizah Qatif Al-Kharj Arar Sakaka',
  BRA: 'São_Paulo Rio_de_Janeiro Belo_Horizonte Porto_Alegre Salvador Recife Fortaleza Curitiba Goiânia Belém Manaus Campinas Florianópolis Natal Cuiabá Santos Ribeirão_Preto Juiz_de_Fora Londrina Joinville Maceió João_Pessoa Teresina Aracaju Caxias Pelotas Uberlândia Sorocaba Criciúma Chapecó Vitória Campo_Grande Volta_Redonda Bragança Novo_Hamburgo Feira_de_Santana Petrópolis Maringá Itajaí Blumenau Ponta_Grossa',
  ARG: 'Buenos_Aires Córdoba Rosario Mendoza La_Plata Tucumán Mar_del_Plata Salta Santa_Fe San_Juan Resistencia Neuquén Corrientes Posadas Bahía_Blanca Paraná Formosa San_Luis Río_Cuarto Jujuy Junín Tandil Rafaela Avellaneda Quilmes Lanús Banfield Morón Tigre Florencio_Varela Sarandí Santiago_del_Estero Catamarca La_Rioja Olavarría Pergamino Campana Zárate',
  COL: 'Bogotá Medellín Cali Barranquilla Cartagena Cúcuta Bucaramanga Pereira Santa_Marta Ibagué Manizales Pasto Villavicencio Neiva Armenia Montería Valledupar Sincelejo Popayán Tunja Envigado Rionegro Palmira Tuluá',
  MEX: 'Ciudad_de_México Guadalajara Monterrey Puebla Tijuana León Juárez Torreón Querétaro San_Luis_Potosí Mérida Mexicali Aguascalientes Chihuahua Toluca Morelia Veracruz Cancún Hermosillo Culiacán Acapulco Oaxaca Pachuca Mazatlán Tampico Durango',
  MLS: 'New_York Los_Angeles Chicago Houston Phoenix Philadelphia San_Antonio San_Diego Dallas Austin Jacksonville Columbus Charlotte Indianapolis Seattle Denver Boston Nashville Detroit Portland Las Vegas Atlanta Miami Orlando Kansas_City Minneapolis Salt_Lake Sacramento Pittsburgh Cincinnati St._Louis Tampa Raleigh Toronto Vancouver Montreal Ottawa Calgary Edmonton Albuquerque',
  JAP: 'Tokyo Yokohama Osaka Nagoya Sapporo Kobe Kyoto Fukuoka Kawasaki Saitama Hiroshima Sendai Chiba Kitakyushu Niigata Hamamatsu Kumamoto Okayama Shizuoka Kagoshima Nagasaki Kanazawa Oita Matsuyama Kofu Mito Tokushima Nagano',
  RSK: 'Seoul Busan Incheon Daegu Daejeon Gwangju Ulsan Suwon Changwon Seongnam Goyang Yongin Bucheon Cheongju Jeonju Cheonan Pohang Gimhae Jeju Anyang Gangneung Gimcheon',
  AUS: 'Sydney Melbourne Brisbane Perth Adelaide Gold_Coast Newcastle Canberra Wollongong Hobart Geelong Townsville Cairns Darwin Auckland Wellington Christchurch Ballarat Bendigo Launceston',
};
const STYLE = {
  GB:  ['{c} City', '{c} United', '{c} Town', '{c} Rovers', '{c} Athletic', '{c} Wanderers', '{c} County', '{c} Albion', '{c} FC', '{c} Borough', '{c} Rangers', 'AFC {c}', 'Real {c}'],
  SC:  ['{c} FC', '{c} Thistle', '{c} Athletic', '{c} United', '{c} Rovers', '{c} City', '{c} Academicals'],
  TR:  ['{c} Gençlikspor', '{c} İdman Yurdu', '{c} FK', '{c} Gücü', '{c} Birlikspor', '{c} Demirspor', '{c} Sporting', '{c} Doğanspor', '{c} Kartalspor', '{c} Yıldızspor', '{c} Gençlerbirliği', '{c} Futbol Kulübü', '{c} Akınspor'],
  ES:  ['CD {c}', 'UD {c}', 'CF {c}', 'Atlético {c}', 'SD {c}', '{c} CF', 'Racing {c}', 'Deportivo {c}', 'Unión {c}', 'Club {c}', 'Real Club {c}', 'Sporting {c}'],
  IT:  ['AC {c}', 'US {c}', '{c} Calcio', 'FC {c}', 'SS {c}', 'Virtus {c}', 'Sporting {c}', 'Polisportiva {c}', 'AS {c}', 'Real {c}'],
  DE:  ['FC {c}', 'SV {c}', 'VfB {c}', 'SpVgg {c}', 'TSV {c}', '1. FC {c}', 'Fortuna {c}', 'Union {c}', 'SC {c}', 'VfL {c}', 'Viktoria {c}', 'Rot-Weiß {c}', 'Blau-Weiß {c}', 'Alemannia {c}'],
  FR:  ['FC {c}', 'AS {c}', 'Olympique {c}', 'Stade {c}', 'US {c}', 'SC {c}', 'Racing {c}', '{c} FC', 'AC {c}', 'En Avant {c}', 'Union {c}'],
  PO:  ['SC {c}', 'FC {c}', 'CD {c}', 'GD {c}', 'Desportivo {c}', 'União {c}', 'Atlético {c}', 'Académico {c}', 'Clube {c}'],
  NL:  ['FC {c}', 'SC {c}', 'Sparta {c}', 'VV {c}', '{c} Boys', 'Go Ahead {c}', 'Quick {c}', 'Excelsior {c}', 'SV {c}'],
  BE:  ['KV {c}', 'RFC {c}', 'Sporting {c}', 'KSV {c}', 'Royal {c}', 'Union {c}', 'Cercle {c}', 'FC {c}'],
  NO:  ['{c} IF', '{c} FK', '{c} IL', 'FK {c}', '{c} BK', 'IK {c}', '{c} FF', 'Odd {c}'],
  DK:  ['{c} BK', '{c} IF', 'FC {c}', '{c} FC', 'AB {c}', 'B93 {c}'],
  PL:  ['KS {c}', 'Stal {c}', 'Olimpia {c}', 'Unia {c}', 'Polonia {c}', 'Warta {c}', 'Ruch {c}', 'Miedź {c}', 'Odra {c}'],
  CZ:  ['FK {c}', 'SK {c}', 'FC {c}', 'Slavoj {c}', 'Viktoria {c}', 'Dukla {c}', 'Sigma {c}'],
  YU:  ['FK {c}', 'NK {c}', 'HNK {c}', 'Radnički {c}', 'Sloga {c}', 'Rudar {c}', 'Mladost {c}', 'Jedinstvo {c}'],
  RU:  ['FK {c}', 'Dinamo {c}', 'Torpedo {c}', 'Metallurg {c}', 'Avangard {c}', 'Spartak {c}', 'Lokomotiv {c}', 'Zenit {c}', 'Arsenal {c}'],
  RO:  ['FC {c}', 'CS {c}', 'Universitatea {c}', 'Unirea {c}', 'Sportul {c}', 'Petrolul {c}', 'Gloria {c}', 'Progresul {c}'],
  GR:  ['AO {c}', 'PAE {c}', 'AE {c}', 'Asteras {c}', 'Iraklis {c}', 'Apollon {c}', 'Ethnikos {c}', 'Panathinaikos {c}'],
  SA:  ['Al-Ittihad {c}', 'Al-Nahda {c}', 'Al-Wahda {c}', 'Al-Fajr {c}', 'Al-Shabab {c}', '{c} Club', 'Al-Najm {c}', 'Al-Qadisiya {c}'],
  LA:  ['Club {c}', 'Deportivo {c}', 'Atlético {c}', 'Unión {c}', 'Sportivo {c}', 'Independiente {c}', 'Real {c}', 'Racing {c}', 'Juventud {c}', 'Estudiantes de {c}', 'Defensores de {c}'],
  BR:  ['{c} EC', '{c} FC', 'EC {c}', 'Atlético {c}', 'Clube {c}', 'Sport {c}', 'América {c}', 'Esporte {c}', 'Ypiranga {c}'],
  US:  ['{c} FC', '{c} SC', '{c} United', '{c} City', 'Real {c}', '{c} Athletic', 'Sporting {c}', '{c} Republic', '{c} Union'],
  JP:  ['{c} FC', 'FC {c}', '{c} SC', '{c} United', 'Sporting {c}', '{c} Athletic'],
  KR:  ['{c} FC', '{c} United', '{c} Citizen', 'FC {c}', '{c} Athletic'],
  AUS: ['{c} FC', '{c} City', '{c} United', '{c} Athletic', '{c} Wanderers'],
  AT:  ['FC {c}', 'SC {c}', 'SV {c}', 'SK {c}', 'Admira {c}', 'Austria {c}', 'Wacker {c}'],
};
// Gerçek kulüplerle birebir aynı çıkan adlar kullanılmaz
const BAN = new Set([].concat(["Wolverhampton Wanderers", "AFC Bournemouth", "Valencia CF", "Córdoba CF", "Elche CF", "Deportivo Guadalajara", "Cagliari Calcio", "Paris FC", "FC Toulouse", "FC Nantes", "FC Metz", "Pau FC", "FC Lorient", "US Boulogne", "Adana Demirspor", "Gaziantep FK", "Manisa FK", "Çorum FK", "Bodrum FK", "FC Famalicão", "FC Arouca", "CD Tondela", "SC Heerenveen", "FC Volendam", "KV Mechelen", "Aberdeen FC", "Dundee United", "Motherwell FC", "Falkirk FC", "Livingston FC", "SV Ried", "FC Winterthur", "FC Luzern", "FC Lugano", "FC Thun", "Randers FC", "Silkeborg IF", "FC Fredericia", "Malmö FF", "FK Pardubice", "FK Teplice", "FK Jablonec", "FK Nizhny Novgorod", "FK Rostov", "FK Krasnodar", "FK Sochi", "FK Novi Pazar", "Atlético Tucumán", "Atlético Tigre", "Deportivo Cali", "Atlético Bucaramanga", "Deportivo Pereira", "Deportivo Pasto", "Club Tijuana", "Deportivo Toluca", "St. Louis City", "Toronto FC", "Incheon United", "Sydney FC", "Melbourne City", "Auckland FC"], ['Liverpool FC', 'FC Annecy', 'Dundee FC', 'Kilmarnock FC', 'FC Sion', 'Adelaide United', 'FC Den Haag', 'Sporting Lisboa', 'FC Barcelona', 'Atlético Paranaense', 'FC København', 'Rosenborg BK', 'FC Midtjylland'], ['Real Madrid', 'Real Zaragoza', 'Real Valladolid', 'Real Oviedo', 'Real Betis', 'Real Sociedad', 'Racing Santander', 'Deportivo Alavés', 'Athletic Bilbao', 'Atlético Madrid', 'Manchester City', 'Manchester United', 'Leeds United', 'Newcastle United', 'Sheffield United', 'Leicester City', 'Hull City', 'Coventry City', 'Stoke City', 'Norwich City', 'Bristol City', 'Bristol Rovers', 'Cardiff City', 'Swansea City', 'Exeter City', 'Lincoln City', 'Bradford City', 'Birmingham City', 'Plymouth Argyle', 'Ipswich Town', 'Luton Town', 'Swindon Town', 'Northampton Town', 'Blackburn Rovers', 'Doncaster Rovers', 'Bolton Wanderers', 'Wigan Athletic', 'Charlton Athletic', 'Oldham Athletic', 'Derby County', 'Stockport County', 'Brighton Albion', 'Oxford United', 'Cambridge United', 'Peterborough United', 'Rotherham United', 'Southend United', 'Carlisle United', 'Colchester United', 'Hartlepool United', 'Scunthorpe United', 'Gillingham FC', 'Huddersfield Town', 'Grimsby Town', 'Mansfield Town', 'Burnley FC', 'Fulham FC', 'Preston FC', 'Brentford FC', 'Middlesbrough FC', 'Reading FC', 'Watford FC', 'Hamburger SV', 'VfB Stuttgart', '1. FC Köln', '1. FC Nürnberg', '1. FC Magdeburg', '1. FC Kaiserslautern', 'Fortuna Düsseldorf', 'Union Berlin', 'VfL Bochum', 'VfL Wolfsburg', 'SC Freiburg', 'FC Augsburg', 'SV Darmstadt', 'Alemannia Aachen', 'Rot-Weiß Essen', 'Hertha Berlin', 'Olympique Marseille', 'Olympique Lyon', 'Stade Rennais', 'Stade Brest', 'Stade Reims', 'AS Monaco', 'AS Roma', 'SS Lazio', 'AC Milan', 'US Lecce', 'FC Porto', 'SC Braga', 'Sparta Rotterdam', 'Excelsior Rotterdam', 'Go Ahead Eagles', 'FC Utrecht', 'FC Groningen', 'FC Twente', 'Sporting Charleroi', 'Union Saint-Gilloise', 'Cercle Brugge', 'Dinamo Zagreb', 'Dinamo Moskva', 'Spartak Moskva', 'Lokomotiv Moskva', 'Zenit Sankt-Peterburg', 'Torpedo Moskva', 'Dinamo Kyiv', 'Rapid Wien', 'Austria Wien', 'Wacker Innsbruck', 'FC Basel', 'FC Zürich', 'Universitatea Craiova', 'Universitatea Cluj', 'Petrolul Ploieşti', 'Gloria Buzău', 'Unirea Slobozia', 'Sportul Snagov', 'Polonia Warszawa', 'Stal Mielec', 'Odra Opole', 'Warta Poznań', 'Ruch Chorzów', 'Miedź Legnica', 'Slavoj Praha', 'Viktoria Plzeň', 'Sigma Olomouc', 'Dukla Praha', 'Radnički Niš', 'Radnički Kragujevac', 'HNK Rijeka', 'HNK Split', 'NK Osijek', 'Iraklis Thessaloníki', 'Panathinaikos Athína', 'Asteras Trípoli', 'AO Athína', 'Apollon Smyrnis', 'Estudiantes de La_Plata', 'Racing Club', 'Independiente Medellín', 'Independiente Santa_Fe', 'Club América', 'Atlético Mineiro', 'Sport Recife', 'América Mineiro', 'Esporte Clube Bahia', 'Real Salt_Lake', 'Sporting Kansas_City', 'Atlanta United', 'Minnesota United', 'New_York City', 'Nashville SC', 'Charlotte FC', 'Austin FC', 'Orlando City', 'Sacramento Republic', 'Philadelphia Union', 'Ankara Demirspor', 'Bandırma Gençlikspor', 'Odd Skien', 'Al-Ittihad Jeddah', 'Al-Shabab Riyadh', 'Al-Fajr Riyadh', 'Al-Qadisiya Khobar', 'Al-Nahda Dammam', 'Al-Wahda Mecca', 'Real Club Celta', 'Juventud Unida', 'Gençlerbirliği', 'Sporting Gijón', 'Unión Santa_Fe', 'Sportivo Luqueño', 'Kawasaki Frontale', 'Gamba Osaka', 'Cerezo Osaka']).map(x => x.replace(/_/g, ' ')));

// ---------- lig yapısı ----------
// [id, ülke, kademe, üst lig, kulüp sayısı, yerli uyruk, yerli payı, komşu uyruklar, güç [lider, 3., orta, son], şehir anahtarı, ad kalıbı, maaş]
const LEAGUES = [
  ['GB1', 'İngiltere', 1, null, 20, 'England', 0.42, 'Scotland Wales Ireland France Brazil Netherlands Spain Portugal Argentina Belgium Germany Denmark Nigeria Ghana', [176, 172, 158, 148], 'GB', 'GB'],
  ['GB2', 'İngiltere', 2, 'GB1', 24, 'England', 0.5, 'Scotland Wales Ireland Northern Ireland Australia Jamaica Netherlands France Nigeria', [140, 134, 120, 107], 'GB', 'GB'],
  ['GB3', 'İngiltere', 3, 'GB2', 24, 'England', 0.7, 'Scotland Wales Ireland Northern Ireland Jamaica', [108, 101, 92, 82], 'GB', 'GB'],
  ['ES1', 'İspanya', 1, null, 20, 'Spain', 0.62, 'Argentina France Morocco Uruguay Brazil Portugal Colombia Netherlands Germany', [176, 168, 140, 126], 'ES', 'ES'],
  ['ES2', 'İspanya', 2, 'ES1', 22, 'Spain', 0.72, 'Argentina Uruguay Morocco Senegal Brazil Portugal', [128, 113, 105, 98], 'ES', 'ES'],
  ['ES3', 'İspanya', 3, 'ES2', 20, 'Spain', 0.85, 'Argentina Uruguay Morocco Portugal', [100, 94, 86, 77], 'ES', 'ES'],
  ['IT1', 'İtalya', 1, null, 20, 'Italy', 0.42, 'France Spain Argentina Brazil Croatia Poland Netherlands Serbia Denmark Nigeria Belgium Portugal', [170, 162, 145, 130], 'IT', 'IT'],
  ['IT2', 'İtalya', 2, 'IT1', 20, 'Italy', 0.6, 'Poland Croatia France Belgium Albania Denmark Argentina Senegal', [119, 116, 106, 96], 'IT', 'IT'],
  ['IT3', 'İtalya', 3, 'IT2', 20, 'Italy', 0.8, 'Albania Argentina Romania Croatia', [96, 92, 84, 76], 'IT', 'IT'],
  ['L1', 'Almanya', 1, null, 18, 'Germany', 0.45, 'France Austria Switzerland Denmark United States Japan Netherlands Croatia Belgium Poland Ghana', [174, 157, 139, 123], 'DE', 'DE'],
  ['L2', 'Almanya', 2, 'L1', 18, 'Germany', 0.6, 'Austria Sweden Slovakia Japan Serbia Denmark Poland', [116, 113, 108, 99], 'DE', 'DE'],
  ['L3', 'Almanya', 3, 'L2', 20, 'Germany', 0.78, 'Austria Poland Kosovo Türkiye', [98, 94, 87, 79], 'DE', 'DE'],
  ['FR1', 'Fransa', 1, null, 18, 'France', 0.46, "Senegal Morocco Algeria Cote d'Ivoire Portugal Mali Cameroon Belgium Brazil Guinea", [176, 154, 137, 129], 'FR', 'FR'],
  ['FR2', 'Fransa', 2, 'FR1', 18, 'France', 0.55, "Algeria Senegal Mali Morocco Cameroon Cote d'Ivoire Guinea", [120, 110, 104, 95], 'FR', 'FR'],
  ['FR3', 'Fransa', 3, 'FR2', 18, 'France', 0.7, "Algeria Senegal Mali Morocco Cameroon", [98, 92, 85, 77], 'FR', 'FR'],
  ['TR1', 'Türkiye', 1, null, 18, 'Türkiye', 0.6, "Brazil Portugal Senegal Cote d'Ivoire Romania Nigeria Serbia Netherlands Belgium Croatia Albania", [160, 152, 124, 116], 'TR', 'TR'],
  ['TR2', 'Türkiye', 2, 'TR1', 20, 'Türkiye', 0.72, 'Albania Portugal Nigeria Senegal Cameroon Brazil', [109, 100, 94, 83], 'TR', 'TR'],
  ['TR3', 'Türkiye', 3, 'TR2', 18, 'Türkiye', 0.95, 'Albania Nigeria', [88, 83, 76, 68], 'TR', 'TR'],
  ['PO1', 'Portekiz', 1, null, 18, 'Portugal', 0.38, 'Brazil Spain France Uruguay Angola Cape Verde Argentina Colombia Nigeria', [154, 152, 115, 110], 'PO', 'PO'],
  ['PO2', 'Portekiz', 2, 'PO1', 16, 'Portugal', 0.55, 'Brazil Angola Cape Verde Guinea-Bissau Spain', [104, 98, 90, 82], 'PO', 'PO'],
  ['NL1', 'Hollanda', 1, null, 18, 'Netherlands', 0.58, 'Belgium Morocco Germany Suriname Curacao France Denmark Sweden Norway', [155, 145, 119, 104], 'NL', 'NL'],
  ['NL2', 'Hollanda', 2, 'NL1', 18, 'Netherlands', 0.75, 'Belgium Morocco Suriname Curacao Germany', [102, 96, 89, 80], 'NL', 'NL'],
  ['BE1', 'Belçika', 1, null, 16, 'Belgium', 0.42, "France Morocco Japan Cote d'Ivoire Senegal Netherlands Nigeria Ghana", [150, 138, 124, 106], 'BE', 'BE'],
  ['BE2', 'Belçika', 2, 'BE1', 14, 'Belgium', 0.6, 'France Morocco Netherlands Senegal Ghana', [100, 95, 88, 80], 'BE', 'BE'],
  ['SC1', 'İskoçya', 1, null, 12, 'Scotland', 0.46, 'England Ireland Australia Wales Northern Ireland Germany Denmark', [146, 120, 104, 97], 'SC', 'SC'],
  ['SC2', 'İskoçya', 2, 'SC1', 10, 'Scotland', 0.7, 'England Ireland Northern Ireland', [94, 90, 84, 77], 'SC', 'SC'],
  ['A1', 'Avusturya', 1, null, 12, 'Austria', 0.54, "Germany Denmark Mali France Cote d'Ivoire Ghana Croatia", [137, 120, 99, 95], 'A1', 'AT'],
  ['C1', 'İsviçre', 1, null, 12, 'Switzerland', 0.5, "France Germany Kosovo Italy Cote d'Ivoire Austria", [126, 119, 110, 100], 'C1', 'DE'],
  ['DK1', 'Danimarka', 1, null, 12, 'Denmark', 0.58, 'Sweden Norway Ghana Iceland Germany Netherlands', [136, 125, 110, 100], 'DK', 'DK'],
  ['NO1', 'Norveç', 1, null, 16, 'Norway', 0.68, 'Denmark Sweden Nigeria Iceland Ghana Senegal', [124, 112, 100, 91], 'NO', 'NO'],
  ['SE1', 'İsveç', 1, null, 16, 'Sweden', 0.6, 'Denmark Norway Finland Ghana Nigeria Iceland', [117, 108, 99, 91], 'SE', 'NO'],
  ['GR1', 'Yunanistan', 1, null, 14, 'Greece', 0.44, 'Argentina Spain Portugal Brazil Serbia France', [148, 142, 112, 102], 'GR', 'GR'],
  ['PL1', 'Polonya', 1, null, 18, 'Poland', 0.54, 'Spain Portugal Croatia Sweden Greece Slovakia', [120, 116, 104, 93], 'PL', 'PL'],
  ['TS1', 'Çekya', 1, null, 16, 'Czech Republic', 0.62, 'Slovakia Nigeria Ukraine Slovenia Serbia', [134, 126, 100, 91], 'TS', 'CZ'],
  ['RU1', 'Rusya', 1, null, 16, 'Russia', 0.68, 'Brazil Serbia Argentina Bosnia-Herzegovina Colombia Uruguay', [142, 138, 119, 109], 'RU', 'RU'],
  ['UKR1', 'Ukrayna', 1, null, 16, 'Ukraine', 0.76, 'Brazil Nigeria Spain Georgia Venezuela Croatia', [143, 116, 104, 91], 'UKR', 'RU'],
  ['SER1', 'Sırbistan', 1, null, 16, 'Serbia', 0.66, 'Ghana Nigeria Montenegro Bosnia-Herzegovina Brazil France', [134, 108, 99, 93], 'SER', 'YU'],
  ['KR1', 'Hırvatistan', 1, null, 10, 'Croatia', 0.62, 'Bosnia-Herzegovina Slovenia Spain Nigeria North Macedonia', [125, 114, 102, 94], 'KR', 'YU'],
  ['RO1', 'Romanya', 1, null, 16, 'Romania', 0.6, 'Portugal Hungary Croatia France Brazil Bosnia-Herzegovina', [119, 114, 99, 88], 'RO', 'RO'],
  ['SA1', 'Suudi Arabistan', 1, null, 18, 'Saudi Arabia', 0.64, 'Brazil France Portugal Spain Morocco Algeria Colombia Nigeria', [140, 129, 103, 95], 'SA', 'SA'],
  ['BRA1', 'Brezilya', 1, null, 20, 'Brazil', 0.78, 'Argentina Uruguay Colombia Paraguay Ecuador', [146, 134, 129, 104], 'BRA', 'BR'],
  ['BRA2', 'Brezilya', 2, 'BRA1', 20, 'Brazil', 0.9, 'Argentina Uruguay Paraguay', [106, 100, 92, 84], 'BRA', 'BR'],
  ['ARG1', 'Arjantin', 1, null, 28, 'Argentina', 0.86, 'Uruguay Paraguay Colombia Chile', [140, 123, 110, 91], 'ARG', 'LA'],
  ['COL1', 'Kolombiya', 1, null, 20, 'Colombia', 0.88, 'Argentina Uruguay Venezuela Ecuador Paraguay', [119, 108, 96, 73], 'COL', 'LA'],
  ['MEX1', 'Meksika', 1, null, 18, 'Mexico', 0.72, 'Argentina Colombia Brazil Uruguay United States Spain', [135, 130, 117, 104], 'MEX', 'LA'],
  ['MLS1', 'ABD', 1, null, 28, 'United States', 0.42, 'Canada Brazil Argentina Colombia Ghana Germany England Mexico Spain', [129, 121, 112, 102], 'MLS', 'US'],
  ['JAP1', 'Japonya', 1, null, 20, 'Japan', 0.86, 'Brazil Korea, South Australia Germany', [112, 109, 102, 91], 'JAP', 'JP'],
  ['RSK1', 'Güney Kore', 1, null, 12, 'Korea, South', 0.86, 'Brazil Japan Spain Portugal', [105, 104, 97, 91], 'RSK', 'KR'],
  ['AUS1', 'Avustralya', 1, null, 12, 'Australia', 0.66, 'New Zealand England Japan Spain', [103, 102, 97, 93], 'AUS', 'AUS'],
];
const TIER_N = { 1: 'Süper Ligi', 2: '1. Ligi', 3: '2. Ligi' };
const WEALTH = { GB1:1.5, SA1:2.2, ES1:1.15, IT1:1.1, L1:1.15, FR1:1.0, TR1:1.25, MLS1:0.95, PO1:0.8, NL1:0.85, BE1:0.75, RU1:0.9, BRA1:0.7, MEX1:0.85, GB2:0.9, JAP1:0.7 };
// küresel yabancı oyuncu havuzu (ağırlıklı)
const GLOBAL = 'Brazil Brazil Brazil Argentina Argentina France France Spain Portugal Nigeria Nigeria Senegal Ghana Cote d\'Ivoire Morocco Serbia Croatia Netherlands Germany Uruguay Colombia Mali Cameroon Belgium Denmark Sweden Norway Poland Japan Korea, South Türkiye Albania Kosovo Algeria Bosnia-Herzegovina Slovakia Austria Switzerland United States Ecuador'.match(/Korea, South|Cote d'Ivoire|Bosnia-Herzegovina|United States|[^ ]+/g);

const COLORS = ['#C8102E', '#1D4ED8', '#0B7A3E', '#F2B705', '#6D28D9', '#0E7490', '#111827', '#B91C1C', '#1E3A8A', '#9D174D', '#EA580C', '#047857', '#7F1D1D', '#0369A1', '#FFFFFF', '#4B5563', '#65A30D', '#A16207', '#BE185D', '#312E81'];
const STAD = ['Stadyumu', 'Arena', 'Park', 'Şehir Stadyumu', 'Spor Kompleksi'];
const STAD_P = { GB: ['{c} Park', '{c} Road', '{c} Lane', 'The {c} Ground', '{c} Stadium'], ES: ['Estadio Municipal de {c}', 'Estadio {c}', 'Campo de {c}'], IT: ['Stadio Comunale {c}', 'Stadio di {c}', 'Arena {c}'], DE: ['{c} Arena', 'Stadion {c}', 'Sportpark {c}'], FR: ['Stade de {c}', 'Stade Municipal {c}', 'Parc de {c}'], TR: ['{c} Stadyumu', '{c} Arena', '{c} Şehir Stadyumu'] };

function gen(seed) {
  const R = E.mkRng((seed >>> 0) || 1);
  const ri = n => Math.floor(R() * n), pick = a => a[ri(a.length)];
  const gauss = () => (R() + R() + R() - 1.5) / 0.5; // ~N(0,1)
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const leagues = [], clubs = [], players = [];
  const usedClub = new Set(), usedName = new Set();
  let cid = 900001, pid = 10000001;
  // şehirleri ülke bazında paylaş (aynı ülkenin farklı kademeleri aynı listeyi kullanır)
  const cityState = {};
  const takeCity = (key, big) => {
    const st = cityState[key] || (cityState[key] = { list: CITIES[key].split(' ').map(s => s.replace(/_/g, ' ')), used: {} });
    const L = st.list; const span = big ? Math.max(4, Math.ceil(L.length * 0.25)) : L.length;
    for (let t = 0; t < 60; t++) { const i = big ? ri(span) : Math.min(L.length - 1, Math.floor(Math.pow(R(), 0.8) * L.length)); const c = L[i]; const u = st.used[c] || 0; if (u === 0 || (u === 1 && i < span && R() < 0.35)) { st.used[c] = u + 1; return c; } }
    for (const c of L) if (!st.used[c]) { st.used[c] = 1; return c; }
    return pick(L);
  };
  const clubName = (style, city) => {
    const pats = STYLE[style] || STYLE.GB;
    for (let t = 0; t < 30; t++) { const n = pick(pats).replace('{c}', city); if (!usedClub.has(n) && !BAN.has(n)) { usedClub.add(n); return n; } }
    let n = city + ' ' + (ri(90) + 10); usedClub.add(n); return n;
  };
  const personName = nat => {
    const P = poolOf(nat);
    for (let t = 0; t < 12; t++) { const n = pick(P.f) + ' ' + pick(P.l); if (!usedName.has(n)) { usedName.add(n); return n; } }
    const n = pick(P.f) + ' ' + pick(P.l) + ' ' + pick(P.l).slice(0, 1) + '.'; usedName.add(n); return n;
  };
  const natPick = (L) => {
    const r = R(); if (r < L.home) return L.nat;
    if (r < L.home + (1 - L.home) * 0.55 && L.nb.length) return pick(L.nb);
    return pick(GLOBAL);
  };
  const NEED = [['GK', 3], ['CB', 5], ['LB', 2], ['RB', 2], ['DM', 2], ['CM', 4], ['AM', 2], ['LW', 2], ['RW', 2], ['ST', 3]];
  const STARTERS = { GK: 1, CB: 2, LB: 1, RB: 1, DM: 1, CM: 2, AM: 1, LW: 1, RW: 1, ST: 1 };
  for (const [id, country, tier, top, n, nat, home, nb, str, cityKey, style] of LEAGUES) {
    const L = { nat, home, nb: nb.match(/Korea, South|Cote d'Ivoire|Bosnia-Herzegovina|United States|Northern Ireland|New Zealand|Cape Verde|Guinea-Bissau|North Macedonia|Czech Republic|Saudi Arabia|[^ ]+/g) || [] };
    leagues.push([id, country + ' ' + TIER_N[tier], country, tier, top]);
    // kulüp güçleri: sıraya göre lider → 3. → orta → son arası, üstüne gürültü
    const [s1, s3, sm, sl] = str; const mid = (n - 1) / 2;
    const lvl = [];
    for (let i = 0; i < n; i++) {
      let s = i <= 2 ? s1 + (s3 - s1) * i / 2 : i <= mid ? s3 + (sm - s3) * (i - 2) / Math.max(1, mid - 2) : sm + (sl - sm) * (i - mid) / Math.max(1, n - 1 - mid);
      s += gauss() * (i < 3 ? 2.5 : 3.5); lvl.push(s);
    }
    lvl.sort((a, b) => b - a);
    for (let i = 0; i < n; i++) {
      const strength = lvl[i];
      const big = i < Math.max(3, Math.round(n * 0.2)) && tier === 1 || (tier > 1 && i < 2 && R() < 0.5);
      const city = takeCity(cityKey, big);
      const name = clubName(style, city);
      const id2 = cid++;
      const seats = Math.round(clamp((tier === 1 ? 9000 : tier === 2 ? 5000 : 2500) + Math.pow(clamp((strength - 70) / 110, 0, 1), 1.6) * 70000 * (0.6 + R() * 0.7), 1500, 85000) / 100) * 100;
      const sp = STAD_P[style] || null;
      const stad = sp ? pick(sp).replace('{c}', sp === STAD_P.GB ? pick(['North', 'South', 'East', 'West', 'Victoria', 'Albert', 'Kings', 'Station', 'Mill', 'Bridge', city]) : city) : city + ' ' + pick(STAD);
      const cnat = R() < 0.72 ? nat : pick(L.nb.length ? L.nb : GLOBAL);
      const coach = personName(cnat);
      let c1 = pick(COLORS), c2 = pick(COLORS); for (let t = 0; t < 6 && c2 === c1; t++) c2 = pick(COLORS); if (c1 === '#FFFFFF') { const t = c1; c1 = c2; c2 = t; }
      clubs.push([id2, name, id, 0, stad, seats, coach, name, cnat, c1, c2, Math.round(strength * 10) / 10]);
      // kadro
      const posList = []; for (const [pos, k] of NEED) for (let j = 0; j < k; j++) posList.push([pos, j]);
      // ek: 2-4 genç
      const nYouth = 2 + ri(3); for (let j = 0; j < nYouth; j++) posList.push([pick(['CB', 'CM', 'ST', 'LW', 'RW', 'GK', 'DM', 'LB', 'RB', 'AM']), 9]);
      for (const [pos, j] of posList) {
        const role = j === 9 ? 'y' : j < STARTERS[pos] ? 's' : j < STARTERS[pos] + 1 ? 'b' : 'd';
        let age = role === 'y' ? 17 + ri(3) : clamp(Math.round(26 + gauss() * 3.6), 18, 36);
        if (pos === 'GK' && role !== 'y') age = clamp(age + ri(3), 19, 38);
        const off = role === 's' ? 3 + gauss() * 5 : role === 'b' ? -5 + gauss() * 5.5 : role === 'd' ? -14 + gauss() * 7 : -26 + gauss() * 8;
        const agePen = age < 22 ? (22 - age) * 7 : age > 31 ? (age - 31) * 2.5 : 0;
        let ca = clamp(Math.round(strength + off - agePen * 0.8), 40, 196);
        // potansiyel: yaşa ve şansa bağlı; gizli cevherler nadir
        let grow = age <= 18 ? 12 + 46 * Math.pow(R(), 1.8) : age <= 20 ? 7 + 36 * Math.pow(R(), 1.9) : age <= 23 ? 2 + 24 * Math.pow(R(), 2) : age <= 26 ? 10 * Math.pow(R(), 2.2) : age <= 28 ? 3 * R() : 0;
        if (age <= 20 && R() < 0.02) grow += 22 + R() * 28; // gizli cevher
        grow *= clamp((205 - ca) / 85, 0.12, 1.1);
        const pa = clamp(Math.round(ca + grow), ca, 198);
        const foot = pos === 'LB' || pos === 'LW' ? (R() < 0.62 ? 'L' : 'R') : pos === 'RB' || pos === 'RW' ? (R() < 0.12 ? 'L' : 'R') : (R() < 0.22 ? 'L' : 'R');
        const height = Math.round(pos === 'GK' ? 186 + gauss() * 4 : pos === 'CB' ? 186 + gauss() * 4 : pos === 'ST' ? 182 + gauss() * 6 : /W|AM/.test(pos) ? 175 + gauss() * 5 : 179 + gauss() * 5);
        const pnat = role === 'y' ? (R() < 0.85 ? nat : natPick(L)) : natPick(L);
        const by = 2026 - age - (R() < 0.5 ? 1 : 0);
        const dob = by + '-' + String(1 + ri(12)).padStart(2, '0') + '-' + String(1 + ri(28)).padStart(2, '0');
        // geçen sezon
        const starter = role === 's' ? 1 : role === 'b' ? 0.55 : role === 'd' ? 0.22 : 0.05;
        const apps = Math.round(clamp(starter * (30 + gauss() * 6), 0, 38)); const mins = Math.round(apps * (role === 's' ? 80 : 55) * (0.85 + R() * 0.25));
        const rel = (ca - strength) / 20 + 1;
        const gRate = { ST: 0.45, AM: 0.22, LW: 0.26, RW: 0.26, CM: 0.09, DM: 0.04, LB: 0.03, RB: 0.03, CB: 0.04, GK: 0 }[pos] * clamp(rel, 0.3, 1.8);
        const aRate = { ST: 0.12, AM: 0.24, LW: 0.22, RW: 0.22, CM: 0.12, DM: 0.06, LB: 0.1, RB: 0.1, CB: 0.02, GK: 0 }[pos] * clamp(rel, 0.3, 1.8);
        const m90 = mins / 90; const goals = Math.round(m90 * gRate * (0.6 + R() * 0.8)); const ast = Math.round(m90 * aRate * (0.6 + R() * 0.8));
        const yc = Math.round(m90 * (pos === 'CB' || pos === 'DM' ? 0.2 : 0.1) * (0.4 + R() * 1.2)); const rc = R() < m90 * 0.006 ? 1 : 0;
        const caps = ca > 150 && age > 21 ? Math.round((ca - 140) * (age - 20) * R() * 0.35) : ca > 130 && age > 22 && R() < 0.2 ? ri(12) : 0;
        const contract = 2027 + Math.min(4, Math.floor(Math.pow(R(), 0.9) * (age < 24 ? 5 : age > 30 ? 2.2 : 4.2)));
        const arch = pickArch(pos, R);
        players.push({ id: pid++, name: personName(pnat), dob, pos, foot, height, nat: pnat, value: 0, peak: 0, contract, club: id2, apps, mins, goals, ast, yc, rc, caps, img: '', caT: ca, paT: pa, arch });
      }
    }
  }
  return { v: 'fic', seed, leagues, clubs, players };
}
// oyuncu tipleri: aynı mevkideki oyuncuları birbirinden ayırır (özellik vurguları motor ölçeğinde)
const ARCH = {
  GK: { sweep: { n: 'Libero kaleci', a: { rus: 3, kic: 2.5, pas: 2, fir: 2, acc: 1.5, cmd: 1 } }, line: { n: 'Çizgi kalecisi', a: { ref: 2.5, oo: 2, han: 1.5, rus: -2.5, cmd: -1 } }, cmd: { n: 'Alan hakimi', a: { aer: 3, cmd: 3, pun: 2, jmp: 1.5, com: 2 } } },
  CB: { stop: { n: 'Sert stoper', a: { tck: 2.5, agg: 3, str: 2.5, hea: 2, bra: 2, pas: -1.5, cmp: -1 } }, bpd: { n: 'Oyun kurucu stoper', a: { pas: 3, cmp: 2.5, vis: 2, fir: 2, tec: 1.5, agg: -1 } }, air: { n: 'Hava hakimi', a: { hea: 3.5, jmp: 3, str: 2, pac: -1.5, acc: -1 } }, fast: { n: 'Hızlı stoper', a: { pac: 3, acc: 2.5, ant: 1.5, hea: -1.5 } } },
  LB: { att: { n: 'Hücumcu bek', a: { cro: 3, dri: 2.5, otb: 2, sta: 1.5, mar: -2, pos: -1.5 } }, def: { n: 'Savunmacı bek', a: { mar: 2.5, tck: 2.5, pos: 2.5, cro: -2, dri: -1.5 } }, inv: { n: 'İçe kat eden bek', a: { pas: 2.5, dec: 2, vis: 1.5, fir: 1.5, cro: -1.5 } } },
  DM: { des: { n: 'Top kesici', a: { tck: 3, agg: 3, wor: 2, sta: 2, pas: -2, vis: -2 } }, reg: { n: 'Derin oyun kurucu', a: { pas: 3, vis: 3, cmp: 2, lon: 1.5, tck: -2, pac: -1.5 } }, anc: { n: 'Çapa', a: { pos: 3, ant: 2.5, cnc: 2, str: 1.5, dri: -2 } } },
  CM: { b2b: { n: 'İki yönlü', a: { sta: 3, wor: 3, tck: 1.5, otb: 1.5, vis: -1.5 } }, pm: { n: 'Oyun kurucu', a: { pas: 3, vis: 3, tec: 2, fir: 1.5, tck: -2, str: -1.5 } }, box: { n: 'Ceza sahasına giren', a: { otb: 3, fin: 2.5, lon: 2, pos: -2 } }, car: { n: 'Taşıyıcı', a: { dri: 3, agi: 2, bal: 2, acc: 1.5, lon: -1 } } },
  AM: { ten: { n: 'Klasik 10', a: { vis: 3.5, pas: 3, fla: 2.5, tec: 2, wor: -2.5, pac: -1.5 } }, sha: { n: 'Gölge forvet', a: { otb: 3, fin: 3, acc: 2, pas: -1.5 } }, dri: { n: 'Driplingci', a: { dri: 3.5, fla: 3, agi: 2.5, bal: 1.5, pas: -1.5, dec: -1 } } },
  LW: { dri: { n: 'Driplingci kanat', a: { dri: 4, fla: 3, agi: 3, bal: 2, acc: 1.5, cro: -1.5, dec: -1, wor: -1 } }, spd: { n: 'Sürat kanadı', a: { pac: 4, acc: 3.5, otb: 1.5, tec: -1.5, dec: -1.5 } }, cro: { n: 'Ortacı kanat', a: { cro: 4, pas: 1.5, sta: 1.5, dri: -1.5, fin: -1.5 } }, ins: { n: 'Golcü kanat', a: { fin: 3, lon: 2.5, otb: 2, cmp: 1.5, cro: -2 } } },
  ST: { poa: { n: 'Fırsatçı', a: { fin: 3.5, otb: 3, ant: 2, cmp: 2, pas: -2, str: -1, wor: -1.5 } }, tgt: { n: 'Pivot santrfor', a: { hea: 4, str: 3.5, jmp: 2.5, bal: 1.5, pac: -2.5, acc: -2, dri: -1.5 } }, spd: { n: 'Sürat santrforu', a: { pac: 4, acc: 3.5, otb: 2, hea: -2, str: -1.5 } }, cf: { n: 'Komple forvet', a: { pas: 2, tec: 2, fin: 1.5, dri: 1.5, vis: 1.5 } }, f9: { n: 'Sahte 9', a: { vis: 3, pas: 3, dri: 2, fla: 2, hea: -2.5, str: -2 } } },
};
ARCH.RB = ARCH.LB; ARCH.RW = ARCH.LW; ARCH.LM = ARCH.LW; ARCH.RM = ARCH.LW;
function pickArch(pos, R) { const o = ARCH[pos]; if (!o || R() < 0.22) return ''; const k = Object.keys(o); return k[Math.floor(R() * k.length)]; }
function archOf(p) { const o = ARCH[p.pos]; return o && p.arch && o[p.arch] ? o[p.arch] : null; }

if (G.DB && G.DB.NAMES) for (const k in POOLS) G.DB.NAMES[k] = POOLS[k];
G.WorldGen = { gen, POOLS, NAT_POOL, poolOf, ARCH, archOf, LEAGUES, WEALTH };
})(typeof window !== 'undefined' ? window : globalThis);
