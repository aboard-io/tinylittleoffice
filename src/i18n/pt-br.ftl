### Os textos em português do Brasil: cada texto que uma pessoa vê, com o identificador à esquerda do “=”
### e as palavras em português à direita. Os identificadores, as { $variáveis } e os grupos seguem o en.ftl;
### num plural o português tem três formas: one (um), many (milhões), other (outros).

## the shell: header

# same
# en: 57f5f5efbc5990f5230aa95359042338b856707b
shell-menu = Menu
# en: 768e0c1c69573fb588f61f1308a015c11468e05f
common-title = Título
# A new document of the app, and one not yet named; { $noun } is the app's noun: "New presentation".
# en: ef9b1a33245907a9a1d7b7c22053168ed660d014
common-new-noun = Criar { $noun }
# en: bd2ce96ba3cfd14a4c62847d4e6bb0b8a3c72d25
common-untitled-noun = { $noun } sem título
# en: a479c9c34e878d07b4d67a73a48f432ad7dc53c8
shell-download = Baixar
# en: 33ce417454bfd838897deaeee2355e818a5d4160
shell-loading = Carregando…
# en: 22456f903bcbdedb06221ade9b87febb47722e40
shell-this-link-holds-something-that = Não é possível ler este link. Ele pode ter sido cortado ao ser copiado.
# en: 7dfd19fef00f41e899fb6e2753b71ae40ba59e6d
shell-n-of-max-link-characters = Restam { $n } de { $max } caracteres no link
# en: 51a6857d24b72bee0d1e541448d0f9c8fd5b8697
shell-n-characters-over-link-limit = { $n ->
        [one] { $n } caractere além do limite do link
        [many] { $n } de caracteres além do limite do link
       *[other] { $n } caracteres além do limite do link
    }
# en: 1cfbe154225ecb3a01f463f1adde07279f1a454a
shell-n-characters-over-link-limit-short-link-holds-max = { $n } caracteres além do limite do link; um link curto comporta { $max }
# en: e7722b7943884e579644a3f5bd2b605afd08a156
shell-n-characters-over-what-short = { $n } caracteres além do que um link curto comporta
# Before a document that lives nowhere but its link (Private, changed) is left for another place: the question and its three answers.
# en: f0bba930d38a38cacb48e472c8d4856caa4d8fa8
shell-this-document-lives-in-its = Este documento não está salvo
# en: 43454bfced276b8a1b83dea8a0bef1794a9bde60
shell-nothing-is-saved-on-this = Ele existe só no seu link. Copie o link para guardá-lo, ou salve-o neste navegador. Voltar também leva de volta a ele.
# en: e0ef0b02c240e569b52e799771dbb4fb07b35818
shell-copy-link-and-go = Copiar link e sair
# en: fdb4eeef33355eb9aed9f11d6ddcdfe0c08a29ea
shell-turn-on-save-in-browser = Salvar no navegador e sair
# en: 634bae7c8177155bc24961f3493f425b66e88c16
shell-go-without = Sair sem salvar
# en: ee7a39c93b7018b92bcff5511a92081df68dd3db
shell-save-in-browser-is-on = Salvar no navegador está ativado. Os documentos que você abre são salvos aqui. Desative no menu.
# en: 97c669558589e3b0cf0917cb9caece8844ba65d9
shell-another-version = Outra versão salva
# en: 87222e82bf5d208052c68fa66c93d131fa18fc67
shell-kept-on-this-device = Salvo neste dispositivo
# en: 266695479a949eec44dea9db4e15fba00163f04e
shell-keyboard-shortcuts = Atalhos de teclado
# en: bc447a3151935ceff76e781c90fb02c45d25f004
shell-nothing-to-keep-yet = Nada para salvar ainda
# en: 8c00f9130260156b1612126a7cf9a23bb3c553d6
shell-open-it = Abrir
# en: ef6e207cc7cea57220ad9a73fc6040b0085bf63e
shell-save-in-browser-is-off = Salvar no navegador está desativado, então nada é salvo. Ative no menu.
# en: 3939d97295147954c5488340b1f427ebbfa51e69
shell-skip-to-apps = Ir para os apps
# en: 286b3810e407b3cef40b582c8ca4b373a58445bf
shell-skip-to-document = Ir para o documento
# en: 03d9aea1885137ab8ab4d9c24250515cb44161f0
shell-this-device-keeps-another-version = Há outra versão de “{ $title }” ({ $when }) salva neste dispositivo.
# en: 25c53c58cba7054a3a2ae9e9b575c7888716ae94
shell-this-link-was-made-by = Este link precisa de uma versão mais nova. Recarregue a página.

## the home page

# en: 276c9361fff15e60f48af4d733ec83315d2bb251
home-blank = Em branco
# en: f25b700ed9f092123a43acb205a6869342cf9dd6
common-templates = Modelos
# The button under an app's tile, naming the template list: "Start Text from"
# The list of an app's documents kept on this device, under its tile: "Write documents"
# en: c647789831582ba7f4b6aad72ea6f425b98aad6f
home-app-documents = Documentos: { $app }
# en: f6fdbe48dc54dd86f63097a03bd24094dedd713a
common-forget = Excluir
# The button that forgets one kept document: "Forget Launch notes"
# en: bbc98cac8e5e1a213d5aa04b3618196a6d28bf49
home-forget-title = Excluir { $title }
# Under an app's documents, the rest folded away: "3 more"
# en: 84ab0eecfadb6332ee8b1ee5c67852b7df54e66f
home-n-more = mais { $n }
# en: 7f2352058be05faa9a191d7ac6eb2cf0a15b228f
home-aboard-project-made-with-respect = Um projeto da { $aboard }. Feito com respeito em Nova York.
# en: a26ce4e876668bb8cdbd6db05cc668d436b73ba6
home-beta-version = Versão beta
# en: 84add5b2952787581cb9a8851eef63d1ec75d22b
home-email = E-mail
# en: 5b5d9a510b8eb3d8ca42591036a5fb8c0402a674
home-templates-for-app = Modelos para { $app }
# en: 5c88e1ec022720d6a2199c408f861dd61bfdbb08
home-app-templates = Modelos para { $app }
# en: 5ea1c79be74b3d7c077d35212d473ca6fbd80c4a
home-templates-for-app-name = Modelos para { $app }: { $name }
# en: 9b96d854dd8e79adb3ee6e1e0e419b50fc1aed43
home-templates-are-not-saved-in = Os modelos ainda não estão salvos neste navegador. Conecte-se à internet para vê-los.
# en: 25d37d0580af5bc389b9332f3640f6d73ef93e48
home-documents-found = Documentos encontrados
# en: 5e46670f6fe68987a7e5c94f03e192aff635df77
home-no-document-here-has-those = Nenhum documento corresponde
# en: 1dfc2a61eb2345a48a2a91b7922b83f580553732
home-search-your-documents = Buscar nos seus documentos
# en: 4f5fbd7fb6a16b16ebe3c347bf43c9a2455a1560
home-n-documents-found = { $n ->
        [one] { $n } documento encontrado
        [many] { $n } de documentos encontrados
       *[other] { $n } documentos encontrados
    }

## the drawer (hamburger menu)

# same
# en: d9a36850b7f3f78365a998cb16cb68b6fd79400d
drawer-apps = Apps
# en: bbfa773e5a63a5ea58c9b6207e608ca0120e592a
common-close = Fechar
# en: d6cbbf296e77dd589e704c39eb4d6575d31a1d22
drawer-default-name = Padrão: { $name }
# en: 1660227e6037ceaaaacebea7ba86a1f92071bd39
drawer-save-in-browser = Salvar no navegador
# en: dd8082be77e9211f033a55131c1a6360f12b0e1d
drawer-what-is-this = O que é isso?
# en: fa7684f5e02290b9144d9d981add78ff873eb052
drawer-turn-on-to-save-files = Ative para salvar arquivos no seu navegador.
# en: af191ab94c0b2f93d5e90820805b9c7f419ce80d
drawer-turn-off-to-remove-all = Desative para remover todos os arquivos e configurações.
# en: db5f691e51583d80782a9c51e78f01c49ccefd02
common-nothing-saved-in-this-browser = Nada salvo neste navegador
# en: 15f47f2fab9454be9fab70ba4bd89293fdc40c0a
common-saving-in-this-browser = Salvando neste navegador
# en: 5e543c55dd0832d9cbbdccc9e22011d240080e50
drawer-remove-all-files-and-settings = Remover todos os arquivos e configurações deste navegador?
# en: 89b86ab0e66f527166d98df92ddbcf5416ed58f6
drawer-language = Idioma
# en: a797e30923ac1be590300ce6b08e63b4e6dc6688
common-theme = Tema
# en: 15360c25a66578ad69e81e4c2fc3f0001e8a2258
drawer-match-device = Seguir o dispositivo
# en: a36ef8aba22905e2d2efbf1ac1d6230d5761859d
drawer-light = Claro
# en: ae1ef01432946b8976b9b58575b3390ab7644db2
drawer-dark = Escuro
# en: 6b21fb791ac05170893860c248401cd24a59b732
drawer-about = Sobre
# en: 515e0d24040d094379cfdc94e3c6c2f63a26f1f6
common-tiny-little-office = Escritório Pequenininho
# en: 399d4aacd52f76ac8090ce08a31e550e2123645d
drawer-about-tiny-little-office = Sobre o Escritório Pequenininho
# en: 6218d1c0ab69084ed45fb0f022b95f382310184a
drawer-tiny-little-office-is-experiment = O Escritório Pequenininho é um experimento da { $aboard }, uma empresa de Nova York de estratégia digital, IA e desenvolvimento de software.
# en: 04a1291dcc6e5d304f04516685710a331963f630
drawer-to-reach-out-with-questions = Para tirar dúvidas, { $email }.
# en: 522edc71559293b5713cff3f13c2dbafd37a56a3
drawer-email-us = mande um e-mail
# en: 98187f1688112fa57c00a326f526288fa3e6b023
drawer-if-you-find-bugs-please = Se encontrar bugs, por favor registre-os no nosso { $github }.
# en: c6651994b242228b647fbbd2a83eccefd957abca
drawer-github-repository = repositório no GitHub
# en: 0fe421942f09b119f9019d2de286f5a43eefd4f3
drawer-all-of-these-notes-these = Todas estas anotações, estes desenhos e estas frases escritas com caneta hidrográfica se apagam com o tempo. Só o efêmero dura.
# same
# en: 45efc495ed63ce777a86a3f8a9f4475269fb7542
drawer-eugene-ionesco-book = Eugène Ionesco, { $book }
# en: be1c21d6fe0ae49ef2cea2d317a4967da26d015c
drawer-discoveries = Descobertas
# en: 687c82861c956e47456186f6522cfc8dbadb8ef6
drawer-documents = Documentos
# en: a5c79e56eede8d4e922d461872629a01dd41ab77
drawer-find-app-template-or-command = Buscar app, modelo ou comando
# en: 45e5f3f72e961cb70134ba35f7a27a9620e515f7
drawer-commands = Comandos
# en: b993b0c537190bfc94b21360ac5abe51e56be36f
drawer-nothing-by-that-name = Nenhum resultado
# en: 85773bc941e47b21f6cc345b225265e3144489be
drawer-add-to-home-screen = Adicionar à tela de início
# same
# en: 9b3cbed5c490c07473546a88768ba29b787e9e52
drawer-size-of-everything = Zoom
# en: 943c5ac9fa7766d7c1ebecbc95c4e0d27b4ef9d4
drawer-to-add-tiny-little-office = Para adicionar o Escritório Pequenininho à tela de início: Compartilhar, depois Adicionar à Tela de Início.

## links that leave the site (kit/ui/link-guard.ts)

# The menu button's tooltip: the Office mark is the menu.
# en: 4a48e81d0d023913c2155eb30954f58853a5591d
leave-tiny-little-office-menu = Menu do Escritório Pequenininho
# The question before a link that leaves the site: "You are leaving Tiny Little Office for" over the site's name, large.
# en: 92ad7c004fe14dea34666631ff31b016eb39ee40
leave-do-you-trust-this-link = Você confia neste link?
# en: 8d85feca3f164857fc84014a8f2ed5cc4846d4c9
leave-you-are-leaving-tiny-little = Você está saindo do Escritório Pequenininho para
# en: 50ef68d5c205237951dae42aa775a66480171c46
leave-this-link-writes-email-to = Este link cria um e-mail para
# en: 102dce223fdc2f3bbdda71f28108e2a6fdf21710
leave-this-link-calls = Este link liga para
# en: afb8b3199e929e5e9f886fdf382599c9d440c71f
leave-not-secure-address-what-you = Não é um endereço seguro (HTTPS). Tudo o que você enviar pode ser lido no caminho.
# en: 003e4888e77a22c782047c7d26d028c5eca46f1c
leave-whole-address = O endereço completo:
# en: fdb31cf3fb383190c6864d4effd5fd6041b330cb
leave-someone-wrote-this-link-into = Este link foi colocado por quem escreveu o documento. O texto de um link pode ser diferente do endereço. Continue só se você confiar nele.
# en: 2e0b45f2a456e8db55f08d7b65e87593a3e9a140
leave-go = Ir
# en: c0f31f8a18b087fc577cbc50e9d37c68cb16c9ae
leave-links-of-this-kind-do = Este tipo de link não pode ser aberto aqui.
# About's last line, a link to the source of the build the site runs: "Running commit abc1234".
# en: 0eda2175601e6a4148c1c8b3f85c330bc7fbcabf
leave-running-commit-commit = Versão em uso: { $commit }
# en: 45469d1ce86c199fb2984929d6c2e408178f7032
leave-this-link-hides-characters-in = O endereço deste link contém caracteres ocultos.

## the copy kept on the device (status lines under the switch)

## sharing: the Share dialog (kit/core/shell.ts), where the link fits (kit/share/limits.ts), the arrival banner

# en: 21697833514286cb120912c109ed55e870e44b01
share-copy-opened-in-new-tab = Uma cópia foi aberta em uma nova aba
# en: ae7b279c96200b853008a352fa110ac2565f3dc5
share-edit-link = Link de edição
# en: 12355fc4c6eeb80306a7fe5199240b694bf2b85e
share-present-link = Link de apresentação
# en: bba41b4c62a01956942830c32fc1498945c30fcd
share-copy-into-new-document = Copiar para um novo documento
# en: 2f84eea5d45da4f1ce1760b85db18a854f4e1b39
share-copy-link = Copiar link
# en: 6e9d1ebfe7124caf277155d2f57b5a6787f30198
share-copy-of-title = Cópia de { $title }
# en: 367f9cb75618d64b28286bdc4a5b8a3f4d7092f0
share-encrypted-here-service-holds-only = Criptografado no seu navegador. Nosso servidor guarda só o link criptografado e o exclui quando ele expira.
# en: db4fb5a00a9a2172e9d45a362ff1b772884f64b5
share-expires-in-n-days-date = Expira em { $n ->
        [one] { $n } dia
        [many] { $n } de dias
       *[other] { $n } dias
    } ({ $date })
# en: ae9d408cb75f0f6745c4a64cb802e6442cc299f4
share-expires-in-n-hours-date = Expira em { $n ->
        [one] { $n } hora
        [many] { $n } de horas
       *[other] { $n } horas
    } ({ $date })
# en: a202af448924971f4ffb4dc06ed405775781207e
share-expires-in-n-minutes-date = Expira em { $n ->
        [one] { $n } minuto
        [many] { $n } de minutos
       *[other] { $n } minutos
    } ({ $date })
# en: 0ef0475467d903f5adb0297bbc7979b7b0792d0c
share-opens-as-pages-to-read = Abre como páginas para ler
# en: 8744400a02796b44742f8f5e5b66216821eab90d
share-opens-in-editor = Abre no editor
# en: 7fbbb75c4e853ef0e42da5fe316344fdf1a6143c
common-whoever-opens-this-link-gets = Quem abrir este link recebe uma cópia própria. As mudanças dessa pessoa não aparecem na sua. Peça para ela mandar o link de volta.
# en: 94b01acececc033463cc7731d659fbcae11c2b47
share-short-link-that-expires = Link curto que expira
# en: fed3d23d480dd0bfe5a0cfff4d9f3dae7857fbe6
share-this-link-expires-in-n = Este link expira em { $n ->
        [one] { $n } dia
        [many] { $n } de dias
       *[other] { $n } dias
    }
# en: 5f55ae03e19eebbbd3a277a7647d0b2ac27c4ec8
share-this-link-expires-in-n-hours = Este link expira em { $n ->
        [one] { $n } hora
        [many] { $n } de horas
       *[other] { $n } horas
    }
# en: a37642996477c73f2e3335a1e06a28d577806b52
share-this-link-expires-in-n-minutes = Este link expira em { $n ->
        [one] { $n } minuto
        [many] { $n } de minutos
       *[other] { $n } minutos
    }
# en: 04609a8df41f042b261ed7cf06b80c2667badd0e
share-this-link-n-characters-fits = Este link: { $n } caracteres, cabe numa mensagem de texto
# en: 822e1dca627d6149b0263bdae6477ca56c62a36c
share-this-link-n-characters-too = Este link: { $n } caracteres, longo demais para { $where }
# en: f9551d11c51a8da0015b0716e3aab327784b2ec2
share-discord-message = uma mensagem do Discord
# en: 36dec9aa0b166bef869350675231f78529bbabd8
share-a-qr-code = um código QR
# en: 13be5551761c07ae1735af2e3fbcea08dae3dce3
share-link-in-google-docs = um link no Google Docs
# en: 66ab040bba28a1d3d5307879564a2bf9ff2ae108
share-telegram-message = uma mensagem do Telegram
# en: aba5163784cd5c92d1a33174634785cace589ca8
share-a-short-link = um link curto
# en: c372595cddc6ae62ad3eb2ddfaa7cb6546e4df31
share-small-nfc-sticker = um pequeno adesivo NFC
# en: 7be07ec57c401332cca2718a0d4a6a516b77527f
share-text-message = uma mensagem de texto
# en: 1efc6b2c2c837a8ce7a9054983d97158307b3c0e
share-chrome-and-edge = Chrome e Edge
# en: 777a1e3310cf18433544371b9f5422bf0ba0ac80
share-nfc-sticker = um adesivo NFC
# en: 219dd04dbbbc2c0867d0f2c748fdc25f6aba89f2
share-some-browsers = navegadores antigos
# en: 77437a6dfcf7562798d4a066e19fd698b357c1a8
share-n-short-links-kept-here = { $n ->
        [one] { $n } link curto guardado aqui
        [many] { $n } de links curtos guardados aqui
       *[other] { $n } links curtos guardados aqui
    }
# en: fbdda8ea6ae4f71eb78a8bd78fa2746784806ffe
share-display-link = Link de exibição
# en: 54c374d4a68f528c4c4022d195a62e22b4bf57bb
share-opens = Abre
# en: c2e98476efb5e35f50dae898c1b56d7085eee7da
share-link-copied = Link copiado
# en: 4dfbe46077fcd9769d6688a682515a0cf12a7d80
share-could-not-copy = Não foi possível copiar
# en: 24897bc1ceb803cb3796e491bc10a252f16a950f
common-share = Compartilhar…
# en: abba02fcdd8b9ce1dde7f39b5b6aa0bd741f0d57
common-qr-code = Código QR
# en: 7f8c79bef572d079a2e70de568104a605b4050cf
common-qr-code-of-this-document = Código QR do documento
# en: 61852524b8f8fb65ef0743aec389512536cc7b64
common-picture = Imagem
# en: 0e66b49d04a43c19bcb2e13a53aff5d174f610fc
common-picture-lowercase = imagem
# en: 22f28423a03ce76e4856d14de46b843c1f27e5b8
common-picture-ellipsis = Imagem…
# en: dd722264c1ee9eec4920b634875457cebfc388e1
common-picture-not-kept-here = Imagem não guardada aqui
# en: 3166432a2daa014cff73f0912bcdc3208242fbe6
common-picture-kept-by-this-page = Uma imagem que esta página guarda
# en: f12c273d1ebff17c0cf1acc1622ee371adc8825a
common-picture-too-large = A imagem é grande demais: aqui se guarda até { $max }
# en: 5987984bd3953aa88448226f480b1c67ad98ab52
share-this-document-is-n-bytes = Este documento tem { $n } bytes; o maior código QR comporta { $max }. Encurte em { $over } bytes e ele caberá.
# en: 716ebea121ec7b8a4dd9ea47314131122cf0aab1
share-this-document-is-n-characters = Este documento tem { $n } caracteres; um link curto comporta { $max }. Encurte em { $over } e ele caberá.
# en: ae5014875f1eec5203f8744323723d2ee679d1cc
share-expires-after = Expira após
# en: 1e1c72c2e33894ad38b820f1d4ed17ef478067be
share-hour = Uma hora
# en: 4286c1f81faa848587ed38925e9b181e939f4998
share-day = Um dia
# en: 51e2a8b00255a6db1c49b306e7ac28f2e6ac9a23
share-week = Uma semana
# en: 6d17c3840dec7c16f42f223c4a5472efbbff08c1
share-month = Um mês
# en: 38c22f9dbdb41d2131b4324b7722c45a1f543420
share-make-short-link = Criar link curto
# en: 94d7d8ee473f817fa4b57737e7a01ec3cd13d4d4
share-making = Criando…
# en: 1c6c031b40782efe6b28678fc42d5569cc11e029
share-hundred-links-day-from-one = Limite atingido: 100 links curtos por dia por endereço. Tente de novo amanhã.
# en: 0b5140c5b10a2b84301b5ef43056b7d89bd2187c
share-short-link-cannot-be-changed = Um link curto não pode ser editado nem excluído. Ele expira automaticamente.
# en: 4d9182a72e391841c2817e9943cf2b07adf70220
share-could-not-shorten-link = Não foi possível encurtar o link.
# en: 4c0067d6b6bd96cdab1ae363ce342312a93834fd
share-this-document-is-too-long = Este documento é longo demais para um link curto.
# en: a4d0b704a911979249dd2629e81a0205fab0aa44
share-up-to-hundred-links-day = Até 100 links curtos por dia por endereço.
# en: e963907dac5cd5c017869b4c96c18021c9bd058b
share-remove = Remover
# same
# en: d0517071aa376e797705058bbad4b658954b9930
common-link = Link
# en: b15dbf0da72e08fcfcf35d2aed0a937335b9cc5e
common-short-link = Link curto
# en: 9095e39b9975250b05476c852d1631a6651924d9
share-new-noun-date-n = { $noun } { $date } n.º { $n }
# Files, compare, posting and embedding: the agent and sharing surface.
# en: 1c2edb3104c7f2adce9ad2a77f3622d1beb0059a
share-mastodon-server-like-mastodon-social = Um servidor Mastodon, como mastodon.social
# en: 64fbd995d3b6b156ee26ae3c03e6516434c34c12
share-change = Alterar
# en: 2a07ce9a22d8e5dc1031e531518f04e50855319f
share-copy-embed-code = Copiar código de incorporação
# en: c3e1c83e5b4172d3c738e37cb69b76d93ce49b8b
share-copy-show-link = Copiar link de apresentação
# en: ad02e14e2841dfbd22ab2caa12b5541c5b01a53a
share-embed = Incorporar
# en: 4eeede7134d362f371fd18b2d63d3199bb24f01a
share-embed-code-copied = Código de incorporação copiado
# en: 682cbb0f328f16ee213c6b44d7012512b55506b7
share-opens-deck-already-presenting = Abre a apresentação já em exibição.
# en: 7858ac3ff63354f37161bd349efe11edd13b89cb
share-post = Publicar
# en: c68fca11627c0ac342583c1782892518730cc40b
share-post-link = Publicar o link
# en: 82584c3ce64f57a310db6846c65628266a88c44d
share-show-preview-of-first-page = Mostrar uma prévia da primeira página
# en: ac1624e1fa626a4ba8b8ee419f0cf118d53fa480
share-picture-of-first-page-and = Uma imagem da primeira página e o título ficam legíveis no nosso servidor por um mês para que a rede possa buscá-los. O documento em si, não.
# en: 6a46f4b4b3f001e64ef9652412aa1ddbdeabc489
share-shared-without-preview-reason = Compartilhado sem prévia: { $reason }
# en: 4def5924266f682e91bcdff1e5ba510a20a36902
share-making-preview = Criando a prévia…
# en: b0e8d8d6d97acaeed4ad09f7b25699817638ae6b
share-page-could-not-be-drawn = não foi possível desenhar a página
# en: b3dcb32d0d95afbd62938ff614915e68ba996861
share-picture-is-over-400-kb = a imagem passa de 400 KB
# en: 398d796772eebe6fc3207881d76d2cf9f155da3f
share-server-could-not-be-reached = não foi possível falar com o servidor
# en: 686fd096a5f35bcfbcdcc5130d1be03e593d7bfa
share-hundred-previews-day-from-one = o limite de 100 prévias por dia por endereço
# en: 959db3cd3ff1a424890a809f9cf7445f37db3289
share-server-refused-picture = o servidor recusou a imagem
# en: af490175b729a82a4315134642a89f1f87681967
share-pages-in-frame-on-another = As páginas, num quadro em outro site, com um link para abri-las aqui.
# en: 9377de06278eacbdf4a297a82b8eb9aa3d4220c0
share-your-mastodon-server = Seu servidor Mastodon
# en: fccb3597262f866e1c1f6a9f20bdd2439a0370b8
share-this-link-n-characters-n-bytes = Este link: { $n ->
        [one] { $n } caractere
        [many] { $n } de caracteres
       *[other] { $n } caracteres
    }, { $bytes ->
        [one] { $bytes } byte
        [many] { $bytes } de bytes
       *[other] { $bytes } bytes
    }
# en: 525f61b6729229b1a8854a9e50bcaa52ea96b131
share-where = Onde
# en: 55f653107f261dcc84be0568f5812694250f2e96
share-max-link-sizes = Tamanhos máximos do link
# en: 24d948e4bdbe5b8224bbc0dfbab1923fab00b98e
share-limit = Limite
# en: f9f775ef8d81d0adcdb54a1de51a58a5ab9d24f6
share-fits = Cabe?
# en: 0e1a1a74c78e1f4b6e8efcb92b18aea677212d76
share-n-characters = { $n ->
        [one] { $n } caractere
        [many] { $n } de caracteres
       *[other] { $n } caracteres
    }
# en: 1991ca167949231900aa143e63134d2584d8de83
share-n-bytes = { $n ->
        [one] { $n } byte
        [many] { $n } de bytes
       *[other] { $n } bytes
    }
# en: 36f6b0318377bb84249e4845275fa2c4e63ebb37
share-no-published-limit = Nenhum divulgado
# en: 5397e0583f14f6c88de06b1ef28f460a1fb5b0ae
share-yes = Sim
# en: f37d6e1b1ff2eeb01d7bee0aadef337300b9db53
share-yes-n-left = Sim, sobram { $n }
# en: 63dfcadd40126551301f363efd454c7d2c610b94
share-no-n-over = Não, { $n } a mais
# en: d2857acb2857d3f0021e0ffbcfc8730c9a6e2548
share-yes-counts-as-n-of-max = Sim, conta como { $n } de { $max }

## privacy (kit/share/privacy.ts, kit/ui/privacy-dialog.ts): the password, what the device holds

# The Share dialog's head line: "Created 9 Oct 2026, 14:03 · by Paul".
# en: 07fd5d289286fa4714b3f407db7875fac90b9952
privacy-anyone-with-link-will-need = Quem tiver o link vai precisar da senha para abri-lo. Ela não pode ser redefinida. Se você perdê-la, perde o documento.
# en: 8c684290ce0b8a8e6cee79a145e17554064a4760
privacy-change-password = Trocar senha
# en: 5be0d11b94b1ba25b2579314f6af69649a900cde
privacy-created-date = Criado em { $date }
# en: 39e64aebf907392389952dded5e20ab4836d876a
privacy-enter-password-to-open-this = Digite a senha para abrir este documento.
# en: 554393a215e479d023a30091a1394f7ca57690e1
privacy-forget-everything = Excluir tudo
# en: 715727cdd46f1bd0703c9e846fcdd4f369ef8313
privacy-preview-sent-with-link-to = Uma prévia enviada com um link para uma rede é uma imagem da primeira página, o título e as primeiras palavras, legíveis no nosso servidor por um mês. O documento em si nunca vai para lá.
# en: a584ece11551d9b1a79856743236c51aba50c44f
privacy-forget-everything-this-site-keeps = Excluir tudo o que está salvo neste navegador e parar de salvar? Seus documentos continuam existindo nos links.
# en: a798882f1c31099bb9500e2da62c0874d8dbed78
privacy-locked = Bloqueado
# en: a543040c9fee74b4b34282797abbf59e9d2c99b7
common-locked-document = Documento bloqueado
# en: d850ee188c7c55b64bc3624534de5c5051a57dc6
privacy-new-password = Nova senha
# en: 1851836868be57a15ca3684a090210f53c7a98f8
privacy-no-password = Sem senha
# en: 6eef6648406c333a4035cd5e60d0bf2ecf2606d7
privacy-none = Nenhuma
# en: b1b8530bbd687503cb5486e906942912fb68c231
privacy-opening = Abrindo…
# en: 8be3c943b1609fffbfc51aad666d0a04adf83c9d
common-password = Senha
# en: 114bea5817640fe6b9eeec86b939ec0e9a7b6d76
privacy-password-removed = Senha removida
# en: ad1909e464528c140bf96a21ce9adda2464956c0
privacy-password-set-link-holds-only = Senha definida. O link agora está criptografado.
# en: dce69146962b392ae2b157aec604eface36e90c0
privacy-password-ellipsis = Senha…
# en: 9dfd349ebee555eb8d652be20dad971cae439eca
privacy-preferences = Preferências
# en: cf01481f626d5127ec7732fcbdb29504f08abefd
privacy-privacy = Privacidade
# en: cefceeebf3cd6d02ddc7aca8c769881a5341e829
privacy-nothing-saved-in-this-browser = Nada está salvo neste navegador. Os itens listados duram só esta visita.
# en: 626a605da9dbcd888eadcad13deebd3a64011c0a
privacy-protected-by-password = Protegido por senha
# en: acef17d00b9a1b6e1e15e76d27ae53635928a7a6
privacy-remove-password = Remover senha
# en: 788f55b0957b15918c6aba279f4f0377a5a1db90
privacy-sealing = Criptografando…
# en: 94408e41c12e924b82da7ea6e79e5cb69ac9e042
privacy-set-password = Definir senha
# en: f897cb67f049674308a073079bd85ad0649f8c82
privacy-short-links = Links curtos
# en: c706d94b54ef0b520420dd58063cfc78bc88c7e3
privacy-set-password-in-share = Defina uma senha, em Compartilhar
# en: e546afa59de2ec4b23ca6c4fafbaddac7bab9240
privacy-short-links-made-here-until = Os links curtos criados aqui, até expirarem.
# en: b556bf027f9123d39581babef7e15564c24866da
privacy-their-names-and-links-for = Nomes e links, exibidos na página inicial.
# en: 5300fdca86b5b32fd463f73704e318a2b8fa9961
privacy-theme-lifetime-of-short-links = Tema e configurações dos links curtos.
# en: 0c6a2cfe53459957b6899930a2e5cd46b6541cec
privacy-this-document-has-password-link = Este documento tem senha. O link, e qualquer link curto feito a partir dele, é criptografado.
# en: 0d21e52aba49ee4331213463b46c2ece33ad3cf4
common-this-document-is-locked = Este documento está bloqueado
# en: 1dc606b1828a1e2f5bbbed9ed30fa3a80712e3d8
privacy-this-document-is-locked-with = Este documento está bloqueado com senha.
# en: 1526a17ee7570e6235eb76a6fef8ce4b6d9a3486
privacy-unlock = Desbloquear
# en: 887b0828ec99930408eb32249f1209057b1b234c
common-unlock-ellipsis = Desbloquear…
# en: ce3661a255464b1b22e6f395685d0e6f9fa077da
privacy-what-this-device-holds = Armazenado neste dispositivo
# en: 8485be9e7b3e998c5f1eef5ce87d2aa67726e3cb
privacy-your-documents = Seus documentos
# en: d21905a9907932f7976e1ca96129c0af871f2715
privacy-your-browsers-history = O histórico do seu navegador
# en: cdff70e571d4ed7aeb1a43cedaf33299bdcd258e
privacy-every-document-opened-here-in = Todo documento que você abre, por inteiro, a menos que tenha senha.
# en: 18b8a03ed6567555edd5005aab5b090984f4b5bd
privacy-not-ours-to-clear = Não podemos apagar isto
# en: 3ca2d1d26637d42b974b313bb8ce231333179a9e
privacy-by-name = por { $name }
# en: a9e72cf83916d4381012a19b329292818f845a43
common-n-documents = { $n ->
        [one] { $n } documento
        [many] { $n } de documentos
       *[other] { $n } documentos
    }
# en: 1a8f1553a9832c92927784f88f31a89cd991e803
privacy-n-links = { $n ->
        [one] { $n } link
        [many] { $n } de links
       *[other] { $n } links
    }
# en: 2ddd4097832d991c46023732a889beeb8ec4c29d
privacy-n-set = { $n } definidas
# en: a97ce1edde4ad396d1cff34063087d0bf5d0e1a8
privacy-copy-this-and-send-it = Copie esta senha e envie separadamente do link. Ela não será mostrada de novo.
# en: 7640428ae16fc2b673d689ddf6b1ea15eed407d3
privacy-make-another = Criar outra
# en: 9a0081f0b2bff82fac1961a403734134b9a3b170
privacy-password-copied = Senha copiada

## a document locked with a password, placed inside another (kit/share/locked.ts, kit/ui/locked-doc.ts)

# The card drawn where it sits; { $app } is the app's name: "A Spreadsheet document, locked with a password".
# en: db4307e70c2d2722c2af2f79643b28e73325e9be
common-with-password = Bloqueado com senha
# en: fa27fac915c0c87aec9006392ae6422f59857f5d
locked-app-document-locked-with-password = Um documento de { $app }, bloqueado com senha
# en: 49db1d83c8636baba474ad11626b5a7c5260976f
locked-with-password-unlock = Bloqueado com senha. Desbloquear…
# en: 507e778ae244911abcb05b73967febd0edb425a5
locked-document-locked-with-password = Um documento bloqueado com senha
# What one of them is called in running text, as an app's noun is.
# en: 78ed9fb58f4437d5d29cf78ba699a560017abe47
locked-document = documento bloqueado
# A placed document whose link cannot be read (cut short when it was copied).
# en: 0c45986cb6755e463398a592a861baaf44018954
locked-this-document-cannot-be-read = Este documento não pode ser lido.
# en: a2a127edeb3eed5dc264fc299b034db6493e1636
locked-that-password-does-not-open = Essa senha não abre este link. Se você tem certeza de que está certa, o link pode ter sido cortado ao ser copiado. Peça de novo, ou peça um link curto.

## words several apps share

# A menu of what can be done to the document as a whole (the Presentation Builder's submenu).
# en: 6e16ec256749730ccec984c8efeb7804db5b9737
common-this-document = Este documento
# { $task } is the task's words.
# en: 15f18f71eefc9fedc6fedd434c2edc6a919bf130
common-done-task = Concluído: { $task }
# en: 00c65041972e0368c2c8b452d60c0a0754fcc9bd
common-drag-to-move-tap-to = Arraste para mover, toque para selecionar
# en: 525df57dc3610e74377113b92951476bb9387e4d
common-move-left = Mover para a esquerda
# en: 3a43e56f34dece6eb3d79dee1eff7b2f87db6040
common-move-right = Mover para a direita
# The group heading the Calendar and the Trip Planner sit under on the home page.
# en: ae2f98a099fe5855c31126233e9c13641ee7fdba
common-plan = Planejamento
# en: 9985434cd07212b8dac01f8e015a1fa8adac9a99
common-chosen-tasks = Tarefas selecionadas
# A link that opens the document (kit/ui/compare.ts).
# en: cf9b77061f7b3126b49d50a6fa68f7ca8c26b7a3
common-open = Abrir
# en: 7bb0ddf9221c03b806b03c209e8366000124aa15
common-task = Tarefa
# en: 090ec5f560fc50377fcd95e5cda128e91b276e98
common-tasks = Tarefas
# en: 1835508670fb85faefa88cd88d4f57d3cdb00716
common-find-app-doc-template-or = Buscar app, documento, modelo ou comando
# en: 0d47323c5ee8dde30a5ca28f6ed6103d42081b97
common-in-this-document = Buscar neste documento
# en: 733a5f2fb910bb704c7993cae3d8224558d405de
common-indent-or-bring-out-in = Aumentar ou diminuir o recuo de um item de lista; próxima célula numa tabela
# en: bf6e36633c2362cb7fa31a0e8f833388a49ba28c
common-move-selected-items-up-or = Mover os itens selecionados para cima ou para baixo
# en: 989fe994e413c509c03d3dd229b775a3ddc4707b
common-nudge-shapes-in-hand = Mover um pouco as formas selecionadas
# en: b11d72438f1b00b65769e9b8597829583dc4d631
common-select-all-words-of-box = Selecionar tudo (primeiro este campo, depois o documento inteiro)
# en: be76d0b25853b431767ca5b5d57ef569bbc6ff2a
common-back-to-words = Voltar ao texto
# en: 0c0b01d469faff60dc3b2d1c035ee0a7caa03852
common-extend-selection = Ampliar seleção
# en: 11a8a25332234992a14424d8aad6fb9ce3d3b287
common-next-or-one-before = Próximo ou anterior
# en: b4365b2ed2016713788d08335e5157985010ac28
common-step-out-close-collapse-let = Fechar ou desfazer a seleção
# en: fb2997642419cda8393061543f140d40a9323957
common-check-or-uncheck-task = Marcar ou desmarcar uma tarefa
# en: 0a4adf12f01d48ecdb89f5eddf5f19fd89d94522
common-too-long-for-qr-code = Longo demais para um código QR: encurte o documento, ou compartilhe um link curto.
# en: 1e14a1c5e931f6ef8ce8378377366f3c68cef56c
common-n-of-count = { $n } de { $count }

## downloads

# en: 5b221e9c2a451799d8f37e2b9874409d5e03ab05
download-print = Imprimir
# en: f304fc6dd3e87a37a6c53cb62344c10a789a7ad9
common-print-or-save-as-pdf = Imprimir ou salvar como PDF
# en: 473b3126e859286ef98d231328fa11a3216823a1
download-picture-png = Imagem (PNG)
# en: 3ad1b6c4e3dcf07e9ac0c95d5303f7ca4f89e55e
common-web-page-html = Página web (HTML)
# en: 1ba61ab4dec3fa0358c9ed0c77d6ac46f598a1f2
download-text-tlo = Texto (TLO)
# en: 840a0fda84379bffc2a266a92bbb990672a7c8d2
download-data-json = Dados (JSON)
# en: f77017c03d9d2be93a74ef7ef7e099dd77976f01
download-downloaded-name = Download concluído: { $name }
# en: 01125e1be1f56cdaa47c6314a158e1219af819b3
download-failed = Falha no download
# en: e7f6a6728b280414756d238ae70084720018ba47
common-open-in-tiny-little-office = Abrir no Escritório Pequenininho
# Under a document cut off at a slide's foot: a link that opens it whole, in its own app.
# en: c510d6c04c0951500c8e43f623e9f8886c378aec
download-see-more = Ver mais

## the bar, shared by every app

# en: 95802daab3a23990338179f72248350c1434cf39
common-insert = Inserir
# en: 19e07430eed6d97d6d73cb4a2967b1f316520f54
bar-bold = Negrito
# en: 1616e2e5405e69c4e3914c67c644a9bd3ac00956
bar-italic = Itálico
# en: 39773aa3efa19090c918baedac1fe737dea25b92
bar-underline = Sublinhado
# en: a93b9a6808a95ca93515164188159659017155cb
bar-strikethrough = Tachado
# en: e1da9275bc5b420601738531d5e4445b44e0e6e9
bar-highlight = Realçar
# en: a3089b7fae27bca3309070e0487079a25b8f1ede
bar-heading = Título
# en: dd870cfcae5fa76d524491679a57b27d41ffb462
bar-bulleted-list = Marcadores
# en: 8294ea4f78d097513144a9b8ba4e6d545a2a19e1
bar-numbered-list = Numeração
# en: 0424f6e7026fa4bc2c4a7043083417315113c79b
common-table = Tabela
# en: 40e31a210a1913fd0a8b28b892780996d154c70d
bar-footnote = Nota
# en: eb9a4bc1c0c153e4e4b042a79113b815b7e3021d
common-date = Data
# en: 39fc72124884d6573e4f9f89585f071ed0782696
bar-undo = Desfazer
# en: 471b94d402d16a5fe7549d001a68ada1f7ddb16f
bar-redo = Refazer
# en: 24345a14377fd821d3932f4e82f6431640955b0b
common-today = Hoje

## the editor (<to-text>): chips, cards and the bubbles

# A footnote's mark, and its words where the notes are drawn, by its number: spoken.
# en: f91f3abb5afff1229edcc701ea915aadef98aca8
common-footnote-n = Nota de rodapé { $n }
# A card standing for another document held in this one, of a kind no app here reads: "abc document".
# en: ae6aebc074024e9de875113693a49f1e19bf555f
common-app-document = Documento { $app }
# The same card when its app is known; { $noun } is the app's noun: "A spreadsheet".
# en: 3f77d60418ea2f6a04196c1e67715b3007390e77
common-noun = { $noun }
# en: adac69379a626c2436948a4ef1792c7d719ef929
editor-code = Código
# en: 6512ee1541e9a6c52d5bf7cf465332e8df25ea3c
editor-connection = Conexão
# en: 86ccb2898e6f07a6967cf007c54e365e26ba776c
editor-n-rows = { $n ->
        [one] { $n } linha
        [many] { $n } de linhas
       *[other] { $n } linhas
    }
# en: 221e4b1822bb3e80534c57d63a89d0f58d85c77b
editor-notes-words = Texto da nota
# en: e9b450d14bc2363d292c84f17cfad5cfbd58a458
common-done = Pronto
# en: d70f93df5e8f9b55be44fbeee9d203972e3383d4
editor-address = Endereço
# en: 74d3b25667541c75d79e0558305f4bda62229bd7
editor-not-address = Não é um endereço
# en: c8648f259049ce8bdb49529963c37a97f75e8d4b
editor-set-link = Definir link
# en: d2de1a2831e7fee28d6c8d214b66da0d1bed30c8
editor-open-link = Abrir link
# en: f377ac75602950b2c36449de5bceb3c12333ac77
editor-change-link = Alterar link
# en: 8d48d1f9e74c4fecd89a67645ca3593ef0964710
editor-remove-link = Remover link
# The selection bubble's name: what can be done to the words selected.
# en: 041a5dec481d6bf0724caeaa84bc135d7d9062d4
common-format = Formatar
# en: e5fd9cfe0e8039111d54b588e77b2bb0cad41c3a
editor-done-lowercase = concluído
# en: 4ed7199b77561b7a7c013f7a8504b6686496302d
editor-not-done = não concluído
# en: 984cfca8d70e0b1e37a9e70c98a219bb12a05f23
editor-bold-italic-and-links = Negrito, itálico e links
# en: a983f10d71bb808f58795f6ae728a6e76f08ce78
editor-one-of-words-column-holds = Uma das palavras que a coluna guarda, ou uma nova
# en: e31d972229de381b461860014dd710856361917a
editor-option = Opção
# en: eb883fb88ed57f39b760fee6ee8f5a04a8cdc7ba
editor-this-browser-lets-page-paste = Este navegador só permite colar pelo teclado ou pelo menu Colar.

## the example in the kit's own documentation

# en: a76d4605993fe042c6e171382b1fba057fa31ff7
example-n-slides = { $n ->
        [one] { $n } slide
        [many] { $n } de slides
       *[other] { $n } slides
    }

## the Word Processor

# en: e8e834c4d268a3032b26958914d01ef0addf080e
common-word-processor = Processador de Texto
# What one of its documents is called, in running text: "Untitled document"; each app's noun is in its section.
# en: 4f8278c89ad16da05fec4fdfc61fe44798b92720
write-document-lowercase = documento
# The group heading the Word Processor sits under on the home page.
# en: d26d55c7f815c82cf430c3915b3bb833d3f02e5e
common-words = Texto
# en: 703864836e29b00a7c7490f714fd2d18474de840
write-words-on-page-headings-lists = Palavras numa página: títulos, listas, links e notas, uma tabela que soma, impressa em papel carta ou A4.
# en: e214b8a29923056887b7edf6635d90dcbb2abe88
write-document = Documento
# en: c8e96421471b1b78515795f2327d6cc3b45fd88d
write-here = Comece a escrever…
# en: 6b8ad00f4398c3aa47f82637d019dad9e4f9da0c
write-subheading = Subtítulo
# en: 05058e0b630498611ebc41894f7b1670dcd5870e
write-paragraph = Parágrafo
# en: b4d812c8bee8056808c14f1b31b6765342c8437e
common-bring-out = Diminuir recuo
# en: aacf42132cce6cf5c1608a5d27f90fcbf93ae851
common-indent = Aumentar recuo
# en: c83b0ec2d98a2ca38077be2f03102aedeb0ab261
write-align = Alinhar
# en: b442b455b6a5e55f249769068c3fcc4832aea89d
write-align-left = À esquerda
# en: a2391118c8141b7f016207cb0da015ce9b3323e4
write-center = Centralizar
# en: 9bb446b31da260be7a0206a0e15270eb6bf47255
write-align-right = À direita
# en: 536d2746f7f2f88df35515a9cd5e44cb1582b9ca
write-justify = Justificar
# en: 2ed7f99f153a2a3dd123644137db651eb191b2b2
write-paper-paper = Papel: { $paper }
# The Look menu: each look's name, then a line about it drawn in its own type.
# en: c1ccf83eea101ddafb5de4e3dea5f3693ae473c0
write-sans = Sem serifa
# en: 2fa97b3a9a6621a3a887ef5686bf4604fa6804e6
write-clean-and-plain-throughout = Limpo e simples do começo ao fim
# en: 56632c1841ab67cf1e7c7179b9c5ea0e32ea81c1
write-bookish-serif-throughout = Uma serifa de livro do começo ao fim
# en: 7daed9b46fb34186159d19a2dca5208daf510f54
write-monospace-ragged-right = Monoespaçada, irregular à direita
# en: 9ec6ab25de9a050b550600a98c5a63e5b2c00bf8
write-serif-and-sans = Serifa e sem serifa
# en: b3ca8ebc46d597ea38c5f4877cf7ae7bfb4e3d68
write-serif-headings-sans-text = Títulos com serifa, texto sem serifa
# en: e0c6a397d49350373ed4d55573e9365c212631bc
write-sans-and-serif = Sem serifa e serifa
# en: d9d9d24d3963e4acfa41725ddd5a228f70b0869f
write-sans-headings-serif-text = Títulos sem serifa, texto com serifa
# en: f69f233005f15802770fd26fbf7ead52ec13d9e6
write-book = Livro
# en: d242210a93b0f91c16b76df2eaf8efc7ae211585
write-justified-indented-small-caps = Justificado, com recuo e versaletes
# en: 5ebe6500747dd5dbad08cc1b33d55fac89ccbe97
write-newspaper = Jornal
# en: ed0ae2181b2137e6b9f63fdbaeed415ac7e73502
write-narrow-headline-two-columns = Uma manchete estreita, duas colunas
# en: 62fb6cfda0506f0ed73ad066151086d3eed2296d
write-horizontal-rule = Linha horizontal
# en: 2650fe50995b55bcff1a125aa230176fe066818a
write-describe-picture = Descrever imagem
# en: bded7b8308bd918ea1d8237a90927f56efe6a030
write-words-for-the-picture = Palavras para quem não pode vê-la
# Insert ▾'s rule in a document: what follows starts the next page.
# en: 830b8871f026d13b7b94d6723471f2b4e152e360
write-page-break = Quebra de página
# same
# en: 9ce3bd4224c8c1780db56b4125ecf3f24bf748b7
common-ok = OK
# en: f2dc2c1e1465864ffbc4e8100c86cfeeafc4fffe
write-this-card = Este cartão
# en: 1e06557fc0660e50a99fa6eef90bff822411e3ae
write-open-in-app = Abrir em { $app }
# en: 108add9c9b3eed03ee5eb57783d780a485840218
write-locked-worked-out-for-you = Bloqueado: calculado
# en: ec0c3b76630fd745381cc215a284820af75a683a
common-footnotes = Notas de rodapé
# en: 5c71d5f47999af43b0a80e72abd8e5b79e736f80
write-back-to-footnote-n-in = Voltar à nota de rodapé { $n } no texto
# en: 6bc94b9eb554810d980ae7fb5673badbbb0b531c
write-back-to-text = Voltar ao texto
# en: be51f46400fec04e375ba1ea35d98d05b69a1a2e
write-n-words = { $n ->
        [one] { $n } palavra
        [many] { $n } de palavras
       *[other] { $n } palavras
    }
# same
# en: 71d562b7d96e16456a25e7230f3bc08bb796552a
write-word-docx = Word (DOCX)
# same
# en: 23e67fceae0d77dd571dd25695fc0499faf1bb77
common-markdown = Markdown
# same
# en: d50fcd6f846a2616a90ec5dd1f67488a993c2743
write-rich-text-rtf = Rich Text (RTF)
# A table in the text: its heads, its handle, its column menu.
# en: f4344253d823d09db13bc3877d37c9618588506a
write-add-column-before = Adicionar coluna antes
# en: 9b3acfc74a5d37d699868ade0ed3d142024174cf
write-column-c-what-it-holds = Coluna { $c }: tipo, nome, adicionar ou remover
# en: 1f01479a40aa348fc273d4d09636403f89eff717
write-table-move-copy-or-take = Tabela: mover, copiar ou excluir
# The templates
# en: cfd76febbb671e54b2f280128fb5c317389758a7
write-a-letter = Uma carta
# en: 7456f1ce5f81c497b66302751f617f60612306f6
write-your-address-date-greeting-point = Seu endereço, a data, a saudação, o assunto, a despedida.
# en: ae3cd6584a49de52c70c1e00ae0a02c8abab166b
write-meeting-notes = Ata de reunião
# en: 7bbe470d4a5d9510c0fcb6844b519d118681beb7
write-agenda-what-was-said-what = Pauta, o que foi dito, o que foi decidido, quem faz o quê.
# en: 9fb58963c66db0c8ca7c638f491e82246e226d30
write-resume = Currículo
# en: 3f3c7baad1c18a4ab23412f60d65b5179346006d
write-name-and-contact-experience-education = Nome e contato, experiência, formação, habilidades: um currículo ajustado a uma página.
# en: 5a0ba3bb83f0992ba00ae94db6a7464210c40711
write-contract = Contrato
# en: 50899f480b3395ee509689b06672ad9d8719e082
write-plain-words-agreement-what-each = Um acordo em palavras simples: o que cada parte faz e como ele termina.
# en: f9f38818c406d0878defb17a2356e1a2c658861a
write-invoice = Fatura
# en: 4e056cf73efd0995ce1e7c5fd88900894935896c
write-who-what-and-how-much = Quem, o quê e quanto, as contas feitas na tabela; pronta para imprimir e enviar.
# en: 80c40a5c8be53118fd8a9fc487b43f20c3014fbc
write-cover-letter = Carta de apresentação
# en: fe727759e1b85df4a1d71348a1a6dfd6ef8e135d
write-applying-for-job-position-what = Candidatura a um emprego: a vaga, o que você já fez, por que eles, em quatro parágrafos curtos.
# en: 1fd79b9555ddf59862d60aa0aa3bb74fb74aae78
write-memo = Memorando
# en: cfa5a189ad757d015661acb500917a198d8a13e1
write-to-from-date-and-subject = Para, de, data e assunto; a mudança em uma frase, o porquê e o retorno que você precisa.
# en: 092f99ea11a34a8490e7a767a83a42fc45634f82
write-minutes = Ata
# en: 34dbbbeddd62f120a000701c56adebc8bae95352
write-formal-meeting-who-came-treasurers = Uma reunião formal: quem veio, as contas do tesoureiro, uma moção e sua votação, as ações.
# en: e04a25d1f69061bfe7770b16891fca2c413bcbe0
write-one-page-cv = Currículo de uma página
# en: 11628c83c5de19d1338628ed7153b648f496b27c
write-typewriter-set-cv-now-before = Um currículo com cara de máquina de escrever: agora, antes, formação, idiomas e ferramentas.
# en: 6ed05e720ccc3ef269db1b38201da8b873acc895
write-newsletter = Boletim
# en: e583899cf44dbc07e6d8d4e7a252d39552e4e3d4
write-block-associations-month-dates-in = O mês de uma associação de moradores: datas numa tabela, boas-vindas, notícias e agradecimentos.
# en: 1dcda804c96da3cc7e73e8a1672d4379a741f11a
write-recipe = Receita
# en: 72490fa559ee9ce5ed498b58b3e2cad900af7155
write-what-you-need-in-table = Os ingredientes, numa tabela que vai de quatro a seis porções, e o modo de preparo, passo a passo.
# en: aa3ddab4d749b73414ddd65201f9c6553b98a49b
write-questions-and-answers = Perguntas e respostas
# en: 1854b96dd11603bed03cce723369ef661a6f34f8
write-questions-people-ask-each-heading = As perguntas que as pessoas fazem, cada uma um título com a resposta embaixo.
# en: 6d234a17fecd5048e790eb4d1c415e17899a0e56
write-press-release = Comunicado à imprensa
# en: ba41d12bbba317bcacf230155abba7ce9e400379
write-news-in-first-line-detail = A notícia na primeira linha, os detalhes, uma citação, os horários e para quem ligar.
# en: 0c30f8a886ae8207e0702b4daf5eda405b19a131
write-news-article = Reportagem
# en: 66280b179ec208e759c8fd7e05a4b1171c355c9f
write-headline-byline-story-in-two = Uma manchete, uma assinatura, a matéria em duas colunas no papel e um gráfico com os números.
# en: 19ad8ec7231e0cc9d9ea7e0684742672018e1f05
write-interview = Entrevista
# en: a8d0cc9ab05d2f4925e897a47c9c9554e289fb4e
write-introduction-then-questions-and-answers = Uma introdução, depois perguntas e respostas, cada pessoa com seu nome.
# en: 94a18e60341a34b6feec02442ec2d70ee1244900
write-book-review = Resenha de livro
# en: a8ccbb45148f664a9800e533e32902524ce8217a
write-book-stars-what-it-is = O livro, as estrelas, sobre o que é, o que funcionou e o que não funcionou.
# en: 1eb36cb79b31a29c161965efdbb310289b4e5814
write-music-review = Resenha de música
# en: 75857043416829c78af6afbfcd886ea90847e06c
write-album-label-and-length-stars = Um álbum: a gravadora e a duração, as estrelas, as músicas, as melhores faixas.
# en: fae48a8f67fd81fb5d54b5a9c2d60929cd5da2f7
write-thesis = Tese
# en: 8dd8017f140560c80229f7d051a8fb2376183e9a
write-title-page-abstract-chapters-with = Folha de rosto, resumo, capítulos com notas de rodapé e uma tabela, e uma bibliografia, composta como um livro.
# en: 42921f1b739a62eb82bc6f16ce47ff5ce5fd4da4
write-grant-proposal = Proposta de financiamento
# en: 381d823ac8ecdff832331120748c151a113b2464
write-ask-need-plan-budget-that = O pedido, a necessidade, o plano, um orçamento que fecha e como você saberá que funcionou.
# en: 1b731d688386e2e229d1c2b671e96c2bfce768a4
write-syllabus = Plano de ensino
# en: fc9a91d648763f9cd04a596f372b833e76f709f8
write-course-when-and-where-what = Um curso: quando e onde, sobre o que é, as semanas e notas que somam 100%.
# en: 3c847b9cd456626c998b9d2793f7701117ee4c80
write-formal-complaint = Reclamação formal
# en: f98daa2b60c626279045f82029a9e58dfcd90f4b
write-what-happened-in-order-what = O que aconteceu, em ordem; o que você quer; e o prazo, antes de tomar outras medidas.
# en: f74c6bc075b1961f73f45729ce6281dc84fb3ccf
write-letter-to-politician = Carta a um político
# en: 2e754026e13e7ebe41d9513e31f94d8268341243
write-ask-your-representative-for-vote = Peça ao seu parlamentar um voto: quem você é, por que isso importa aqui e uma pergunta.
# en: de21096f37522d15740e7a4acd69efc811f9b5ce
write-love-letter = Carta de amor
# en: a6977a11c96b06575fd8359e1bb9e3dea5a21fcf
write-ordinary-things-missed-letter-across = Coisas simples, com saudade: uma carta à distância, numa fonte serifada.
# en: 1af339528a1814a5f1dc409f2d108e0308035b87
write-wedding-speech = Discurso de casamento
# en: b040a94a7bd386ebaee15aa4c4535da004fadc4c
write-how-they-met-what-you = Como se conheceram, o que você viu desde então, uma palavra a cada um e o brinde.
# en: c88c994e6c6c50db17576753df90aac55138155f
write-eulogy = Elogio fúnebre
# en: cdc87e623e95678f786543dd272ba279df15e8ee
write-life-in-few-minutes-where = Uma vida em poucos minutos: onde começou, quem a pessoa foi, do que você vai sentir falta.
# en: 6c63ce6d4727a3fb46c16a62ac8d536b0b61fd08
write-zine-essay = Ensaio de zine
# en: ecce024c73aadb2150552b3419d5aa1c3cb72c17
write-personal-essay-for-small-magazine = Um ensaio pessoal para uma pequena revista independente, datilografado.
# en: 563a631aba8690962836c99d15886672eb96ef62
write-petition = Abaixo-assinado
# en: 6d3ace089783eb6cf5e5fe47a7d74a3ee5c21f39
write-what-you-ask-why-and = O que você pede, por quê, e os nomes de quem concorda.
# en: a6a1d25b018c9318540556e3fe374fdf8b23aff8
write-terms-of-service = Termos de serviço
# en: 79b220d914e24eb7ac79428e72639e8547d8ab9a
write-small-businesss-terms-in-plain = Os termos de um pequeno negócio em palavras simples: reservas, preços, chaves, imprevistos, encerramento.
# en: fe3b114dccf2739f949d65ac4101037eb8f92543
write-open-as-outline = Abrir como estrutura de tópicos
# same
# en: de69a629f9c30af3f481110f0f42a7c0c5efacfb
write-a4 = A4
# en: ee14050617b7b58e17aabccd61c241ccdafc6379
write-letter = Carta
# en: c036e85b63c6818f6732a2898cf85f30f8074bfb
write-name-this-column = Dar nome a esta coluna

## Insert's dialog (kit/ui/insert-dialogs.ts): Tiny Little Office Doc

# en: d5674bb4dcb8c5fe378eb9cd0bb9d1849ed37581
insert-tiny-little-office-link = Um link do Escritório Pequenininho
# en: cdea71ff947c2b49dd7d7ea146fd3efeb9fa5677
insert-opening-short-link = Abrindo o link curto…
# en: 9d2d34c4b04d8410e0025beb7899a31d1bc57c04
insert-paste-link-of-another-tiny = Cole o link de outro documento do Escritório Pequenininho, longo ou curto: a primeira página aparece aqui.
# en: 7e4861cdc8de2c0c4cf87ca37c9130a92051b5b0
insert-this-is-not-tiny-little = Este não é um link do Escritório Pequenininho, ou ele expirou.
# en: 1eb05dc15f4e90a6a61c46b111812e974555cd81
insert-tiny-little-office-doc = Documento do Escritório Pequenininho
# en: 7bb236efe4e244196e506d65542626cfe368bb09
common-tiny-little-office-doc-ellipsis = Documento do Escritório Pequenininho…
# Insert ▾'s group of the apps a new document can be made in, inside this one.
# en: f9f93f3f14cfa3eea1bfcfee97ae22cd15b25e0d
common-new-document = Um novo documento

## another document edited in place (kit/ui/doc-dialog.ts); a table's size is Rows × Columns

# en: 77dfd2135f4db726c47299bb55be26f7f4525a46
common-cancel = Cancelar
# en: 52d0b35277ee4b2b66ec4016620c658d99c7b57a
doc-rows = Linhas

## charts (kit/draw/chart.ts)

# en: 7b6451ab3171ebc15cd43dfe0d80c1a0062c902e
chart-empty-chart = Um gráfico vazio
# en: ad5fb3b6084bf40286ee5437a7f894e0088a499d
chart-bars = Barras
# en: eb911036281c4d6d5c0b067a7951e39b0aca7b63
chart-flows-sankey = Fluxos (Sankey)
# en: ecbdb15a7119ffa05cdc38ee38e20c129e28a8bc
chart-flows-list = Fluxos: { $list }.
# en: c6fd3870c86e7422a0146e1e2a052437fb8e51e2
common-lines = Linhas
# en: 5a2f5ac996eef952d239a22e8d68296faf975994
chart-nothing-to-chart-yet = Ainda não há dados para o gráfico
# en: 7631740b7c7b5a09ad168ae28580b5c9ca4b8c06
chart-nothing-to-chart-yet-rows = Ainda não há dados para o gráfico: linhas de De | Para | Valor
# en: 9318d4f63aeffddc47d4520c722ad70f0ec6c63a
chart-pie = Pizza
# en: 40c20d94e78fa142819df8cc9440d30e65329975
chart-series = Séries
# en: 79b2c4ce6295c191bf1031160055f59fb8174174
chart-kind-chart-data = Gráfico ({ $kind }). { $data }

## the Spreadsheet

# en: 12acc4f41c4ad8ed5996ac33a2f066e024ba1c65
sheet-clear-these-cells = Limpar células
# en: c527ea0aeba3f2d0104802279fed7e595157b78e
sheet-fit-this-column-to-its = Ajustar esta coluna ao texto
# en: b92fe41ac34453cd0368f0fa5d00d1e9b0279c12
sheet-cells-in-hand = Células selecionadas
# en: 119faf17cd1de268ce34ade4f9bae4520774f640
sheet-check-ref = Marcar { $ref }
# The column type that holds words as typed.
# en: c3328c39b0e29f78e9ff45db674248b1d245887d
common-text = Texto
# en: cc6fdf1b0963eceb567d2f5b641f4950751636eb
common-spreadsheet = Planilha
# en: 469342764c059045df7b47882a77d96ceb261898
sheet-spreadsheet-lowercase = planilha
# en: 7e53821f70ae16079c4a6a64c52a91fae645bc5f
common-numbers = Números
# en: 05634091c29d83162cee95ca003dc222a3bab8ea
sheet-spreadsheet-with-formulas-named-cells = Uma planilha com fórmulas, células nomeadas e gráficos; três colunas para começar, mais conforme precisar.
# en: 7aeba4cd15b1afc5015285c0854f0edae2380d36
sheet-budget = Orçamento
# en: d99860b75cc866415325dd845f03e65f1b9fc648
sheet-planned-against-actual-line-each = Previsto x realizado, uma linha para cada, com a diferença e os totais.
# en: 0a0a7c3be7656f55cd259d558c2d0eb59b893b88
sheet-expense-log = Controle de despesas
# en: c2effbb05c6382e67befb796de9be3ad264a1cbb
sheet-date-what-how-much-which = Data, o quê, quanto, de que tipo; um total acumulado no fim.
# en: a2d841e763d975477b0e1a51d15e6f25c9023d4a
sheet-training-log = Diário de treino
# en: d5b29b7fbac7da4d79a420a8108f0c98bb1ab61a
sheet-what-you-did-and-how = O que você fez e quanto, uma linha por vez; um total para cada tipo de coisa.
# en: 4d89a20e90ff128c4329c067414e272156b4b196
sheet-project-tracker = Acompanhamento de projeto
# en: a9f287fb1ede11b35e739a207cac5eddcfd2116d
sheet-tasks-with-owners-start-and = Tarefas com responsáveis, datas de início e entrega contadas a partir de hoje, dias de cada uma, como vai cada uma e um visto quando concluída.
# en: 83c8cb0557f1a8ab76094b2801ae0b4cd23e4741
sheet-loans-compared = Comparativo de empréstimos
# en: 8ae3fb1476eab673ec96c9e2614cad18cbd6f497
sheet-amount-rate-and-years-for = Valor, taxa e anos de cada empréstimo; a parcela mensal (PMT), quanto custa no total e os juros.
# en: 53f4e4eb1a489c6a14658993062fc985a80bd775
sheet-subscription-business = Um negócio de assinaturas
# en: f14ffb32b12ec6d73e3971054ddf5248de50852a
sheet-visitors-who-sign-up-pay = Visitantes que se cadastram, pagam e ficam: um modelo em fluxos, com as premissas ao lado para você alterar.
# en: 2f6636a8892aa5d7f9781b630c2131dc8652a7f1
sheet-cafe = Um café
# en: ce157b2ac144f603ec936234eb69d9d524c3354f
sheet-customers-day-what-they-spend = Clientes por dia, quanto gastam e para onde vai a receita do mês: insumos, aluguel, salários, lucro.
# en: 27f8244e11467491805da5dcaace666e1176df07
sheet-freelancer = Um freelancer
# en: c7da5aec39e9bdd23c061f2f34a9ecb65f9f20a2
sheet-hours-rate-and-weeks-make = Horas, valor e semanas formam as faturas do ano; saem as despesas e os impostos; o que sobra é o ganho líquido.
# en: 53ca3d56131df7985cdd58b24a369278bce0d723
sheet-mutual-aid-fund = Um fundo de ajuda mútua
# en: 4df80f44a8c21f77f84393546555c9ab3224fe85
sheet-monthly-donors-and-one-off = Doadores mensais e doações avulsas enchem o fundo; saem dele auxílios, um pouco de administração e uma reserva.
# en: 992dbb972d7850082f91f3f43d7b68391091a32e
sheet-month-by-month-with-chart = Mês a mês, com gráfico
# en: 876c69fa93189c4e89f57aeec964d0573e61be81
sheet-this-year-against-last-line = Este ano comparado ao passado, uma linha por mês, num gráfico de linhas.
# en: 467dda8775e7e01a3dacd9ff5d247da7caf931d3
sheet-household-budget-by-month = Orçamento doméstico por mês
# en: f61119c5b20c1ed2360f6aa2b583872a1fc9c474
sheet-six-months-of-homes-bills = Seis meses de contas e gastos de uma casa, uma coluna por mês, com totais nas linhas e colunas, comparados ao salário.
# en: 2c2609efcdcac42f94b3d73758d40d3f2f79dfd8
sheet-savings-goal = Meta de poupança
# en: 49ff61e9d2d6e99106df2e02e7a626aa5186c112
sheet-what-went-in-each-month = O que entrou a cada mês, o que já foi poupado e o que falta, com a meta ao lado para você alterar.
# en: ca1ec97c50f7647ef3588d5de58af33939c01646
sheet-habit-tracker = Controle de hábitos
# en: 7a2638dee7c38146953a64566dbd8fc8ea77d8d4
sheet-four-habits-checked-off-day = Quatro hábitos marcados dia a dia por duas semanas; o quanto foi cumprido a cada dia e em quantos dias cada um.
# en: d80f6ec7eac0c80248e2c7b452e21f89673449f2
sheet-reading-list = Lista de leitura
# en: c809293d68f1061cf7062072d2efc8fe95fe9262
sheet-books-read-being-read-and = Livros lidos, em leitura e os próximos, com os dias de cada um e as páginas lidas neste ano.
# en: 6e14850d9abea09c879f881a4773537f91cf2ac2
sheet-workout-log = Diário de musculação
# en: b2a1db48bce10aa5ac4b8eb894555098ecbaac30
sheet-sets-reps-and-weight-for = Séries, repetições e carga de cada exercício, o volume calculado e a sensação de cada um.
# en: 5be9810c81e208adc153f7aa0cc70f64c988d737
sheet-time-sheet = Folha de horas
# en: df9c77cdd1cdf96f00633ef7f822543a7185dbc6
sheet-weeks-hours-by-client-and = As horas de uma semana por cliente e tarefa; as faturáveis calculadas pelo valor de cada uma, e os totais.
# en: da7a3e11a9c1686127720177adfd2bbfed7224e0
sheet-trip-costs-split = Despesas de viagem divididas
# en: bcc455f94ab37c41dad441a4152ac7961c3118ad
sheet-who-paid-for-what-on = Quem pagou o quê numa viagem de quatro pessoas; a parte justa de cada um e o que cada um deve (negativo é dinheiro a receber).
# en: 3fcd3bd6c3c0517dc23b7c9c8a424a6ba7c30c9a
sheet-schedule-with-dates = Cronograma com datas
# en: 9cfdf52e38ee970ebd6feac438c7d2cb6abd25c5
sheet-job-in-steps-each-starting = Um trabalho em etapas, cada uma começando quando a anterior termina: quem, quantos dias, a data final e os dias úteis.
# en: 2a3b772f6e347425b5a235a2e956004ed5177213
sheet-grade-book = Diário de classe
# en: 0e6fce40b16529c27d306da8834f33a391a5ca5b
sheet-classs-grades-for-essays-quizzes = As notas de uma turma em redações, testes e um projeto; a média e o conceito de cada aluno, e a média da turma.
# en: 7d9ac107a69e997e571bd6906b535f6802bc5569
sheet-membership-roll = Lista de sócios
# en: 3bc0a32ca3d296ee9217f44adf3cf4d3c3dbd080
sheet-who-belongs-their-plot-and = Quem faz parte, seu canteiro e sua tarefa, quando pagou e quando renova, quem tem chave, e as mensalidades recebidas.
# en: b884fda377a19ce445f8ec49bd90f2784834978c
sheet-seating-count = Contagem de lugares
# en: 4e00db4efd970061e8ff6cd63f723c7385ad1637
sheet-tables-for-wedding-seats-guests = Mesas de um casamento: lugares, convidados, vagas livres e os pratos escolhidos, com uma conferência de que os pratos batem.
# en: 8a535a1def73648a0a55a9bfa21c9d370e434ce5
sheet-poll-results = Resultado de enquete
# en: df60ac32ce5b04bf11e53f97d296db53c2a2cda2
sheet-answers-and-votes-for-each = As respostas e os votos de cada uma, desenhados como uma pizza acima.
# en: bfee938677dd9bf5dab2de4f9558c07a06d616fd
sheet-fundraising-thermometer = Termômetro de arrecadação
# en: f6873b16e788104f3e409c1c06243db77d2a6e04
sheet-what-has-come-in-week = O que entrou, semana a semana, comparado à meta: um gráfico acima, o total até agora em destaque.
# en: 20ded69e290360ef0be6b1fd22e648ca398d7ed3
sheet-invoice-ledger = Registro de faturas
# en: 2404f6c1a633f188d6395d7b35f7dd1486c597b6
sheet-every-invoice-sent-when-to = Cada fatura enviada: quando, a quem, de quanto, quando foi paga, o que ainda se deve e quanto está atrasado.
# en: 300d29fd5f327e8c7a0f4614d4125d93570eeeff
sheet-inventory = Estoque
# en: cca3ceb6d79e8c2e922aa21c8675223c1b96c275
sheet-stock-on-hand-against-point = O estoque disponível comparado ao ponto de reposição; o que pedir, quanto vale e um alerta quando está baixo.
# en: ba8d2875e56e1ee2a745057f4de807182be4bb9b
sheet-petty-cash = Caixinha
# en: 8c7a0a9d0703152466c522d2d8bbd55cfcea218d
sheet-money-in-and-out-of = Dinheiro que entra e sai do caixa, quem gastou e com quê, o saldo após cada lançamento e um visto para o recibo.
# en: dca1686c53daf52f46495f2a961a3346006e41ac
sheet-rate-card = Tabela de preços
# en: 1a3c8694038b9c6d56a26e131d62c3616e165a77
sheet-freelancers-services-with-hours-each = Os serviços de um freelancer com as horas de cada um; preços e preços de urgência calculados a partir de um valor por hora.
# en: b9d1a465f75615e0b55ff620ec057c608971b8ed
sheet-mortgages-compared = Comparativo de financiamentos
# en: 43ecdf4a244c2e1c022c6c08a3ba1c07f107ece3
sheet-four-offers-on-one-house = Quatro propostas para uma casa: o empréstimo após a entrada, a parcela mensal, o total com impostos e os juros.
# en: 54695e5df6ef00663252186d998a600f9bac4c58
sheet-unit-converter = Conversor de unidades
# en: d2e0c086c77046805d1cc8934044bb315bf00aec
sheet-miles-and-kilometers-pounds-and = Milhas e quilômetros, libras e quilogramas, temperaturas de forno, xícaras e galões: digite uma quantidade, leia a outra unidade.
# en: 9d2911edf283fc08872808d554a1017460fbe86f
sheet-tournament-bracket = Chave de torneio
# en: ad907a82b59f9d64761c80d6b2fe13c2a3b04fc2
sheet-eight-teams-single-elimination-each = Oito times em mata-mata: o placar de cada partida, o vencedor calculado e os vencedores levados até a final.
# same
# en: 0e2d6a433d926deb1903e03f166c76cd50bd542d
sheet-excel-xlsx = Excel (XLSX)
# same
# en: 3281188351b89c8e2db28d6da7af4992d415de90
common-csv = CSV
# en: 795a4ad3f904388d715a0384382b361f16342610
sheet-chart-svg = Gráfico (SVG)
# en: 3001366084e5b141572a5a7b708f24fc835d2720
sheet-chart-png = Gráfico (PNG)
# en: 492630372c601d63c25590ebdc75ab6f34a2ff74
sheet-empty-sheet = Planilha vazia
# en: 2decd02b722b692c9d30d7de5e0c1191d1968de7
sheet-n-of-max-shown = ({ $n } de { $max } mostradas)
# en: 9e85be5a97dd107512bd06368b695b4265a662c9
sheet-50-more-rows = Mais 50 linhas
# en: 46dd847f36799647b69659ed71327486c70728ea
common-add-column = Adicionar coluna
# en: dff758e7f1104295adde7af1bb92396f6c7c88a7
common-add-column-after = Adicionar coluna depois
# en: 66c7734789e19cbeef3a5ac185ea732139aed213
sheet-chart = Gráfico
# en: a0e276f06261f873cb144d086a0f3c33941f43f7
sheet-chart-of-table = Gráfico da tabela
# en: 1d66c3d0758e71b315e012814dc35df62cfab9d2
sheet-checkbox = Caixa de seleção
# en: 3c5512cb6f54f5f5483d681781a71d95982c8769
sheet-column-after = Coluna depois
# en: 6d36997d9f52785865f243c2436502c328d12b1f
common-column-c = Coluna { $c }
# en: b4a57f5f40871854cb181f17a04c4e72c5c4048a
common-column-c-holds = Tipo da coluna { $c }
# en: b657e2a4e550834ea13d1026bf21694fb9a65c3c
sheet-column-c-type-what-it = Coluna { $c }: { $type }. Tipo, ordenar, adicionar ou remover
# en: cf723c59b62a173547c39c3d661c4ee7c240bab1
common-columns = Colunas
# en: 40c14f884fe7e5b4e58ea4bd6f6d522bae43134b
common-delete-which = Excluir { $which }
# en: 51f5ba33dabbc2c8aa4e3e640e0b27cb55aea1be
common-drag-to-fill = Arraste para preencher
# en: 87b8f44339c3a345782b1fa838bfa3b0406567b3
sheet-abc-or-123-for-this = Tipo de coluna
# en: 69ff8ba19299f697ed3f5401bb7c03f0abbc4c67
sheet-drag-to-resize-double-click = Arraste para redimensionar, clique duas vezes para ajustar
# en: 363a9922cf56c76397d7b72ae8425d30d0438b33
sheet-fill-down-from-top-row = Preencher para baixo a partir da linha de cima
# en: 549a401f55bc461388a4f5f8554db5e0749d0a28
sheet-fill-right-from-first-column = Preencher à direita a partir da primeira coluna
# en: 51f5ba33dabbc2c8aa4e3e640e0b27cb55aea1be
common-fill-drag-to-carry-these = Arraste para preencher
# en: 4425eb9442fea0435d290b7a34f1ad8a6980e789
sheet-fit-columns-to-page = Ajustar as colunas à página
# en: 720f58fb1f9353ab3c904b888ccb774c40393e06
sheet-formula = Fórmula
# en: f1e410ad1472b42cb42cc98962428637290b6706
sheet-function = Função
# en: 4c0ab96e8dd44e528589261be865f136fcbae564
sheet-high-to-low = Do maior ao menor
# en: 22c03da74b04607929f25258870ac2571a1b46bf
common-insert-n-rows-above = Inserir { $n ->
        [one] uma linha
        [many] { $n } de linhas
       *[other] { $n } linhas
    } acima
# en: 5e3141f35e5d110b9f6303876cf866971f689046
common-insert-n-rows-below = Inserir { $n ->
        [one] uma linha
        [many] { $n } de linhas
       *[other] { $n } linhas
    } abaixo
# en: ae3b3fa65ff4f34adbaf5d76e694293bb2059fbf
sheet-letters-keyboard = Teclado de letras
# en: 7177342b32d961e7d51feb4571231982a48a0772
sheet-lock-these-cells-so-reader = Bloquear estas células para que os leitores não possam alterá-las
# en: 893190219ca26f4bad6f2395b91da6295cab23b6
sheet-locked-part-of-model = Bloqueado: parte das fórmulas do modelo
# en: b1b588e8ffba9c37d560f4b4d63c6344d009ce2e
sheet-low-to-high = Do menor ao maior
# en: 1dc043bb8eb5646851ff808477bb5d3573739f1c
sheet-money = Dinheiro
# en: 709a23220f2c3d64d1e1d6d18c4d5280f8d82fca
common-name = Nome
# en: 3f37ebdc04c6216818bd5bbf8724175546a880c8
common-name-of-column-c = Nome da coluna { $c }
# en: c103a2458adcf85547000188a915ccb91f45ee9c
sheet-names-cell-to-its-right = Nome para a célula à direita
# A money column's currency (Money picked in a column's menu): the field's hint, and what it says of words it cannot read.
# en: d02550533b8780a7e646803c3b7b9cb7a78ba756
sheet-symbol-like-or-code-like = Um símbolo, como $, ou um código, como USD. Vazio usa o do documento.
# en: 1224b5538c873fc11d856120fedeb76e516529c6
sheet-symbol-of-up-to-three = Um símbolo de até três caracteres, ou um código de três letras.
# en: 630470a61228c20119f270074f1e0b6a4c2d9151
sheet-no-chart = Sem gráfico
# en: b7baa1d40c4ea29afc9098732bffee2a861a6c44
sheet-number = Número
# en: 80838be5576c4b333f764e352ef9e6c5292b2b78
sheet-open-link = Abrir { $link }
# en: 1d6f3ce763f138e0025747a9d3ae7f30efc75531
sheet-opens-when-clicked = Abre ao clicar
# en: ac556cf5938d2104533c38103305f6cf60ba245d
sheet-percent = Porcentagem
# en: 4f9fa8ea1af8cde7cca877c50ca723eeadee35dc
common-remove-this-column = Remover esta coluna
# en: 12ee6fe44798c4fe94090bef612f25e903d9cd15
sheet-resize-column-c = Redimensionar a coluna { $c }
# en: fa84cb8f7793313625378f4a9caa43b1abbf650b
sheet-rich-text = Texto formatado
# en: 45c89f220501dfd15e267bf7d636dc7a76526971
sheet-row-above = Linha acima
# en: 9be9bf4f94705d404df5c715fda96ae93fda7494
sheet-row-below = Linha abaixo
# en: 95d5eb6f6a50994282979432eb3c4dc5836db2e2
common-row-n = Linha { $n }
# en: 7d69f57d4baecc18e3e40be8d939c9d2cbc2e2f1
common-row-n-lowercase = linha { $n }
# en: 8fcfbe7f09950cb9105bd4280c43ee2524090dcf
common-row-n-insert-or-delete = Linha { $n }: inserir ou excluir linhas
# en: 767a59f7f0079a019b266853b864269f92d10d82
common-rows-b = linhas { $a }–{ $b }
# en: b92fe41ac34453cd0368f0fa5d00d1e9b0279c12
sheet-selected-cells = Células selecionadas
# en: 26b30f90bad8aab892824738a0dc60bd11d082be
sheet-show-all-text = Mostrar todo o texto
# en: 9580fcbce0c31ceaa47eb583e5f7ce637fdc8a0a
sheet-shown-as-typed = Texto simples
# en: a2a5bdeca9391be1e0cdff1c19895bae7fadc2c2
sheet-sort-rows-by-it = Ordenar por
# en: ff87bd67a9f3709f0a4247baa8ba4de4a5bd5fd2
sheet-suggested = sugerido
# en: eda0b8f3c389658a7369166fd4c36099e380adff
sheet-is-as-wide-as-it = A planilha já tem o máximo de 26 colunas.
# en: 0f54b98f336606a21f0bcbdc77afa4474b2b1966
sheet-is-full-its-last-rows = Não é possível adicionar linhas: as últimas linhas não estão vazias.
# en: 7a74dff615ee3bcbc90d8c31886f01082413c776
sheet-three-at-least = Mínimo 3
# en: c97ecbf8fed8c8a3a0d51412e2e9bd4c8539ba26
sheet-unlock-these-cells = Desbloquear estas células
# en: 7e592be640ccac5b2bdf24df5b74d19326b5094a
sheet-what-it-holds-sort-columns = Tipo, ordenar, colunas
# The Spreadsheet: any column removed, the Option column, rich cells, a chart put in from Insert.
# en: 63362bbc585e9e03cbf63abe945bcf99aa4d8cc5
sheet-keeps-one-column = Uma planilha precisa de pelo menos uma coluna
# en: 7208e66f41dd004e736a1840e2a99d288a4c2060
sheet-choices = Opções
# en: 38b6d89278519f90efb25eb841096bc63d9095e0
sheet-choices-for-ref = Opções para { $ref }
# en: a871e2c9206cb4854cc06c30bc6de95cb82f9700
sheet-has-one = A planilha já tem um gráfico
# en: f0dfb92a1f16391ab3bd5478ce9d8c0f2d74bf95
sheet-edit-cell-caret-at-its = Editar a célula com o cursor no fim
# en: 28d1a54d2e35ad87c0d19942f68d70ddbf67bcee
sheet-put-back-what-cell-held = Restaurar o valor da célula
# en: 2b69414b3787eaa8a38f2f1a9c4a48aff7dd78a5
sheet-put-dated-rows-on-calendar = Colocar as linhas com data num calendário

## downloads: hand-offs to another app (kit/file/exports.ts)

# en: f03b6f674b16abfbc970946d0781228b3407655e
export-open-in = Abrir em
# en: 7f7b61c3d0574fa0bae27972834652c8b6f222e6
export-pdf-file = Arquivo PDF
# en: 20ab05206208a4e9bea088d36c6640c781c6bf65
export-copy-link-that-downloads-ext = Copiar um link que baixa o .{ $ext }
# en: 389a8e30f70f547f507d418d67a8048c7eb2eda4
export-could-not-share-ext = Não foi possível compartilhar o .{ $ext }
# en: 5869a7d435c371c52a7c02fe623f625c5062ba1c
export-could-not-show-ext = Não foi possível mostrar o .{ $ext }
# en: b31bab5111d8c6e8c5b51deffa133f4e7063ec37
export-download-ext = Baixar o .{ $ext }
# en: 6d92cb44456263f51e52b62171b3602b54c5fec0
export-share-ext = Compartilhar o .{ $ext }…
# en: f9b579ae7d7104f25e1800d18a5b3e89343618cb
export-view-ext = Ver o .{ $ext }

## the icon library (kit/ui/icons-picker.ts)

# en: 716f63b96e0c263222949a3b8a00cdb4f46d3183
common-icon = Ícone
# en: 07b3e447db02b7cc20a78a57c316febae22ed72b
icons-favorites = Favoritos
# en: a8b63bb6a000ce6560e6126bf0fade0a56fef128
icons-search-icons = Buscar ícones
# en: 7fcd8d44c6f295423534073543e6050ddd8cf497
icons-suggested = Sugeridos
# en: edb8f6c14252759cd8673c61a24376d32e17b93a
common-icons = Ícones
# en: 7d9b3876b6aa451cf6a99a0323e97ba79d6a4a27
icons-no-icons-match-q = Nenhum ícone corresponde a “{ $q }”.
# en: 213898967018ae7e0c3b4bf96e59877f9d434ca7
icons-search-by-name-or-by = Busque pelo nome ou pelo significado (“dinheiro”, “clima”, “ia”) para achar qualquer um de { $n } ícones.
# en: 95553ba8a4056a6f9817d2dbbf0be4c66d9eacd7
icons-no-icon = Sem ícone
# en: 1935c7dc9183bd8f7d4987f70ff5592b29d45397
common-icon-or-emoji = Ícone ou emoji
# en: b37554f695b15005fd23907b9488e0a8ad4bca5f
common-people = Pessoas
# en: 1699cec34f8ca2d63e0b366fc1fe83d5de3a0c13
icons-search-icons-and-emoji = Buscar ícones e emojis
# en: da588993ff27cbb60e3c1cecefb192d389748ef0
icons-or-emoji = Ícones ou emojis
# same
# en: 5090a9e78c899272a10648b39e7689bc40072825
icons-emoji = Emoji
# en: d30201283cf13108c4beeb8c7c1787e5cda37590
icons-no-icons-or-emoji-match = Nenhum ícone ou emoji corresponde a “{ $q }”.
# Unicode's emoji groups, as the picker's Emoji set names them.
# en: d883a36d4ea749e2946b208450185bccfbca11c2
icons-smileys-emotion = Carinhas e emoções
# en: 45f4db9fab3599be7af02e3a58af52988789725d
icons-people-body = Pessoas e corpo
# en: fee7d0c1beea3c67c9a835315496da822a22e839
icons-animals-nature = Animais e natureza
# en: a9704a2ad9afea5f9d4d1504458f91e253557264
icons-food-drink = Comidas e bebidas
# en: 4cea7e0a28a73fafbe052e8132f1c86cd07a68ed
icons-travel-places = Viagens e lugares
# en: e58f7f889902c81b8879128fede278022f0e459c
icons-activities = Atividades
# en: 72a83add2c5ede877c10d23f302d3e17accbadab
icons-objects = Objetos
# en: 22ad664e9eb98b75a73333b2b2395fc4b52e6fc9
icons-symbols = Símbolos
# en: 5d728758adcdd5154d3be55552c1c061ef1489b2
icons-flags = Bandeiras

## the Drawing Tool

# The group heading the Drawing Tool sits under on the home page: Design. 'Draw' is the Animator's mode for drawing.
# en: bfa50c7a3838fc883b8f4fd701b280e77a3952ea
draw-draw = Desenhar
# en: 51c99e5a9ce98b2b6990b55b10a46d2fd23a18f1
common-drawing-tool = Ferramenta de Desenho
# en: f4f99578c04e974810cdd12ceb7ae902de7291d3
draw-drawing = desenho
# same
# en: 59b035367211a9382930b2a4c13637dbc33c4f32
common-design = Design
# en: 0077c4c9a2bcb4318b7a85a034bc75912afc3cb5
draw-boxes-arrows-icons-and-labels = Caixas, setas, ícones e rótulos numa grade; ou pixel art, que pode virar um ladrilho de fundo.
# en: b807ee7758852c19e577610f2c56bf3ee0fb29bb
draw-request-flow = Fluxo de requisição
# en: 00cbc89498c2f280038a754777730896717e8071
draw-browser-asks-server-which-reads = Um navegador consulta um servidor, que lê os dados: caixas ligadas por setas.
# en: 0b2cbbcb4742328b0a7288f1b69223de737b2d15
draw-flowchart = Fluxograma
# en: f7a7e4b122a1c6db709d59b923a8e915ae67c9b3
draw-three-tiers = Três camadas
# en: 8d884dc3538d977a76ea897e377b897d4b3cdc0c
draw-phone-and-laptop-api-database = Celular e notebook, uma API, um banco de dados e um cache: um sistema desenhado com ícones e ligações.
# en: d5786d3d397a91b189e23529401c4f8d35cd09b0
draw-floor-plan = Planta baixa
# en: fddd68346c75bb66ad003c667e573feb965f7ca4
draw-one-bedroom-apartment-from-above = Um apartamento de um quarto visto de cima: cômodos como retângulos, com rótulos, e as portas como vãos.
# en: 38a0d171dc9e21d8e32aacfbb8a170dad9977d9c
draw-pixel-heart = Coração em pixels
# en: 7f51a7b112b9965b1cf5d78f9b43f76de5ad8f0d
draw-16-by-16-heart-in = Um coração de 16 por 16 em pixels, para colorir ou recomeçar.
# en: c65ee0720b3ba1dac7268415c7c987faabecc4a8
draw-background-tile = Ladrilho de fundo
# en: e78fb3ca7b230e0df30391c85eec105bf55656bd
draw-8-by-8-pattern-that = Um padrão de 8 por 8 que se repete: use como fundo de um desenho ou de qualquer página.
# en: 99cb45a6f4e975a5a7be78811422b5933dd6598b
draw-card-for-ninetieth-tilted-on = Um cartão para os noventa anos, inclinado sobre um fundo de confete: letras grandes, flores, o carinho de todos.
# en: 2020c98a00da0ecd8574350e226b7d4c448a451f
draw-phone-screen-sketched-in-boxes = A tela de um celular esboçada em caixas antes que alguém a construa, com notas sobre por que cada parte está ali.
# en: 106c289912d69f2f02f64b1c195daa945a29c19f
draw-rosette-with-ribbons-for-volunteer = Uma roseta com fitas para o voluntário do ano, para imprimir, recortar e prender.
# en: c9c7469b74c0a43646cb4a46279d9930b271ca19
draw-block-party-from-above-stage = Uma festa de rua vista de cima: o palco, as barracas, os primeiros socorros e onde se encontrar se você se perder.
# en: 6d12c8adbefeaeacac0d48274df3a195ca9a1d17
draw-badge = Crachá
# en: 32787c0201e95e7dd6ca00aa5dd63210e278e3db
common-birthday-card = Cartão de aniversário
# en: be3883124104a86065f65c46fcf4edff20e0842f
draw-can-we-refund-it-stores = Podemos reembolsar? A política de devolução de uma loja em perguntas, respostas e o que fazer.
# en: 619a6e052e5343b8fbad2bfbc5a35d0aa4ec763f
draw-event-map = Mapa do evento
# en: 6349ac251c1b86c4744c7e0361a5e72ea5e38402
draw-four-16-by-16-icons = Quatro ícones de 16 por 16 numa grade, sol, nuvem, chuva e tempestade, para copiar numa previsão ou num botão.
# en: 9c6396f6f0d3ea9cb4720d61fecd3ede243d72c8
draw-game-sprite = Sprite de jogo
# en: 8752fbad4e546cb5ffe343544f280f98fc20d43f
draw-logo-sketch = Esboço de logotipo
# en: 26dbc52edd1d138f4ab006d860b56dee54bf919f
draw-order-to-doorstep = Do pedido à porta
# en: 9bdb2a0b447519986c24ccc21eaf68976587c9fc
draw-pip-frog-32-by-32 = Pip, o sapo, um herói de 32 por 32 de cachecol vermelho, com contorno e pronto para animar.
# en: d8cca3dd62ad1e4c37a8b10c054464bbcb13e3c9
draw-room-plan = Planta da sala
# en: fcba7b3fe14a456c5dd428b4e0b28552efa25751
draw-living-room-rearranged-sofa-rug = A sala reorganizada: sofá, tapete, estante e escrivaninha em escala, com o arco da porta desenhado.
# en: 8640aa92343372c68f5d72660821c342598d8b38
draw-three-ideas-for-coffee-roasters = Três ideias para a marca de um torrefador de café lado a lado, o nome em tamanho grande e um prazo para a escolha.
# en: 68224d905ee1bc5c63082121b1e80cf6fe7d08c1
draw-weather-icons = Ícones de clima
# en: 0d07d8bcde49fe88082ab75f75e2fd49bbcef253
draw-what-happens-to-package-from = O que acontece com uma encomenda desde o momento da compra: um processo em etapas, com ícones e ligações.
# same
# en: a5be156d0e860e683861363db9d3c32c664ca943
draw-wireframe = Wireframe
# en: 3e8785ece820edb3b53646af4cc1d4e3d40e13cb
common-picture-svg = Imagem (SVG)
# en: 833ba107dc3d58db8b9f35a717d7bd43c83a0817
draw-background-tile-svg = Ladrilho de fundo (SVG)
# en: 34f2e94dc9cb747e7afc204c645943fa3ab68196
draw-background-tile-png = Ladrilho de fundo (PNG)
# en: 75f5b48c5980dd2997738dd7416aa5fe8ca60e9a
draw-animate-this-drawing = Animar este desenho
# en: a42ec2578a2a55cc28dcfbd53e3c34dee5d31d78
draw-drawing-of-things = Um desenho de { $things }.
# en: 2759692cb0d64c0c370b6516074bb1de744a31a2
draw-drawing-of-n-unlabeled-shapes = Um desenho de { $n ->
        [one] { $n } forma sem rótulo
        [many] { $n } de formas sem rótulo
       *[other] { $n } formas sem rótulo
    }.
# en: f33cdbb01b5b65fe3fe8928669d13ca09b3b5403
draw-leads-to-b = { $a } leva a { $b }
# en: b9e37b62382792094f5463a54183d523118a25a0
draw-joins-b = { $a } se liga a { $b }
# en: e0883468badf6a5f9c1cfe0ce209a16939a64683
draw-empty-drawing = Um desenho vazio
# en: 1f9c4a5ed21a39ed45db86eb13cbff389eede2cf
draw-pixel-art-n-by-n-filled-squares-filled = Pixel art, { $n } por { $n }: { $filled ->
        [one] { $filled } quadrado preenchido
        [many] { $filled } de quadrados preenchidos
       *[other] { $filled } quadrados preenchidos
    }.
# en: 2aafc8e9796ba5ac5ccffa1800cf6c5ba65250fb
draw-pixel-art-n-by-n = Pixel art, { $n } por { $n }
# en: 8598222918d3c6e513d63060cf55e2971ded729a
draw-select = Selecionar
# en: c158695a64adb40952c1cf9fde78b62bd6147f42
draw-rectangle = Retângulo
# en: 8580e3175f4eb7461a5fac359ee86cd4c559d555
draw-ellipse = Elipse
# en: b3850e04b5cc10929206d2336efa79a041358d57
draw-diamond = Losango
# en: ea9676003762818513c636984faeaa0ae356839a
draw-line = Linha
# en: 3a4758c3cc8dac2d76026d0733816741f9b21d43
draw-arrow = Seta
# en: 24421a551f456e8f5bde7180378b590f0337c041
draw-join-two-shapes = Ligar duas formas
# en: cf6c07e7054fad4d6a8affaf62f285e16525c46e
draw-pen = Caneta
# en: c72e323a57434ede3b6eb0cc235109eb76833c55
draw-any-shape-tap-for-each = Polígono: toque em cada canto
# en: 016a5405a0b425e7d1ac65317df59b45ce5fb1f5
draw-freehand = Mão livre
# en: 8a48ec1f6c073fad0326a0e9251a18e4c88660b5
draw-drag-to-draw-line-or = Arraste para desenhar uma linha ou forma
# en: dcd096d38fc0be24bd96ac76246e98341b853208
draw-rounded-box = Caixa arredondada
# en: 08596d60c57fd87e530cbdd2a06052b06d8c4137
draw-hexagon = Hexágono
# en: b116d77a368034d3de6ca1dc0414de7dfd49400b
draw-parallelogram = Paralelogramo
# en: 817b354dc01a34895eab0c37e21af38dc0850d08
draw-cylinder = Cilindro
# en: 2c924e3088204ee77ba681f72be3444357932fca
common-note = Nota
# en: b406fb57b29fc76f71864fbb37f0238045f84d9d
common-black = Preto
# en: cc9db3a795571c7e71f45670a1da7ff49b5f1557
common-red = Vermelho
# en: 09fb6aaba7940a7b7ffdbc9cbb9b3498303c1bad
common-orange = Laranja
# en: 933bf21afdd55a0d2283845fed0e7bbdd1f5db49
common-green = Verde
# en: 7d44bc449c2a26374800a503f10f3d8949505f40
common-blue = Azul
# en: 32576f4fedc07f63020353af6a8aac66c4452c4c
common-purple = Roxo
# en: 3b4e294693563cc45de95b9db8b4abeabfac77db
common-indigo = Anil
# en: 3526f607bcd4f51ad0bc05f814579a42c2c0ba57
common-yellow = Amarelo
# en: b3d97fd6dece388a968e367f3ac4b9e64d739f52
draw-sky = Celeste
# en: 54076359fdc7f1f0e000b9ae15b96f8b09866acb
draw-pink = Rosa
# en: 168cbb2ea52b9e34d271accecfa7d7951e948a99
draw-clear = transparente
# en: b1985e387405e4d4afb40d5dac9b2656f5d6f770
draw-shapes = Formas
# en: 4bab2d8fe13fa6ab57f80098b414f0f734c5dd25
draw-more = Mais
# en: 34f9968677e8b728f4405bf338fba32c66bd2a77
draw-icon = Ícone…
# en: 64dd60fe1a049fe6db3eb1369dec2e42bf428e21
draw-background = Fundo
# en: e1946387893c804aeadc93e5df5af3416cf1dc53
draw-remove-background-tile = Remover o fundo
# en: 1d0c8304baedcf8e3a78982c2e7c0b04622bf2a0
draw-color = Cor
# en: cfdd099c4751f2f9aef2491f411111906956e0f2
draw-arrange = Organizar
# en: 8c4e184c7224521ecdb958ef6eb40a05b5171f9a
draw-no-fill = Sem preenchimento
# en: 7adb6736cf2c9ae017b128f98738ffbae0e58655
draw-fill = Preencher
# en: 1f65ed95fba62cd5b74b58c2ca9ba63448117160
draw-bring-to-front = Trazer para frente
# en: e259d4e19e695a41e2f10680f2e3f5693711382a
draw-send-to-back = Enviar para trás
# en: 972d57379db3e5be76d4ead709fef1ad71ff03d6
common-duplicate = Duplicar
# en: 5301648dcf6b53cefc9ed52999aaa92d4603cae0
common-edit = Editar
# en: f6fdbe48dc54dd86f63097a03bd24094dedd713a
common-delete = Excluir
# en: d7bc7e98ec7a8acfd61dabe29e1e9156adf86fb9
draw-put-icon-on-this-shape = Colocar um ícone nesta forma
# en: 33bde816f0f7a53b8de67b8f8d6981f47e28159b
draw-place-icon = Colocar um ícone
# en: 4fc05f2763ba31e2d3be5f08e7d0bab5d5dcbf78
common-zoom-in = Ampliar
# en: a4ae4b24a1f5369c2bff61abdbc221170e4b27d8
common-zoom-out = Reduzir
# same
# en: e30eff925100b7c3e119ed678e39009e962455b0
draw-alt = Alt
# en: f978200b112084eef0c088e1d0075ad2fbca39cf
draw-alt-text = Texto alternativo
# en: 5cb1c64554b7e1dc72e12360f2d04f33dc206b1d
draw-alt-text-alt = Texto alternativo: { $alt }
# en: d039700b1af48db561cd71c056aed2737e8fae32
draw-add-alt-text-describe-this = Adicione texto alternativo: descreva este desenho para quem não pode vê-lo
# en: 676f1e162fc4f58007821f7c1a55b893e9a04715
draw-what-does-this-drawing-show = O que este desenho mostra?
# en: c8636572fb4b9e79bae4c9fef82fc8109961c471
draw-diagram-of = Um diagrama de…
# en: 5a33f2e7e84274a5291191ca3105e62d897eee0e
draw-read-aloud-to-people-who = Lido em voz alta para quem não pode ver, e guardado com o desenho onde quer que ele seja incorporado ou baixado.
# en: 988c63b77eade4f718f9d469cb36e35bff976839
draw-describe-from-shapes = Gerar a partir das formas
# en: ac302ae45938c985822f097507602d624128f1d0
draw-tap-or-drag-to-paint = Toque ou arraste para pintar; as setas movem, Enter pinta.
# en: ea263dc45b04f2755ac61a51deecc96ade3fb6a9
draw-tap-each-corner-tap-first = Toque em cada canto; toque no primeiro de novo, ou pressione Enter, para fechar.
# en: ccdc55c46a79ea604962ddda9cc010311bdca4fe
draw-drag-to-draw-end-where = Arraste para desenhar; termine onde começou para fechar numa forma.
# en: ef5a6074bd843b506d359711212e8236802d80c4
draw-press-on-one-shape-and-let-go-on-another = Pressione em uma forma e solte em outra.
# en: 1005cc8c1dafc1f9eb422bf2ac68290b492fdfd1
draw-now-other-shape-tap-it = Agora a outra forma: toque nela, ou escolha com as setas e pressione Enter.
# en: e3686f1c55ec91e31825e1d9510abf592d80b08a
draw-drag-to-move-them-together = Arraste para movê-las juntas. Shift+toque adiciona ou remove uma forma.
# en: eb36764c60ec7a17dd6ac3ec7dbbd22ee401778e
draw-press-on-one-shape-and = Pressione em uma forma e solte em outra
# en: 199f4e86afea4f2d42eb40b63ce8599168575e06
draw-tap-where-icon-goes = Toque onde o ícone deve ficar.
# en: 86da5e24511bad8c1cace935e830c0625b04b607
draw-drag-on-canvas-to-draw = Arraste na tela para desenhar, ou toque para colocar um.
# en: a5742851f0f81d3bdcf184cb2a164390f3e989bb
draw-eraser = Borracha
# en: 5136ae1b5bfe9175a6ed64915e648bdc240443a7
draw-pencil = Lápis
# en: d60e52fb8066ebf1bf1329750c068e7042c783fd
draw-clear-grid = Limpar a grade
# en: 45ecea7c16e725c14cfec68f5b12d1545f222a73
draw-use-as-background = Usar como fundo
# en: 507f52dfd67fb731677bb9ae6971f9b5e891bc84
draw-grid-is-now-background-download = A grade agora é o fundo. Baixe-a como ladrilho, ou use em qualquer página com tile:.
# en: 209a1a74ee8eec09b861bc34e5ddb08a1357a364
draw-pixel-grid-n-by-n = Grade de pixels, { $n } por { $n }. As setas movem; Enter pinta com a cor atual.
# en: a9deda2292f9b3c9a827e2aa71e0da6b4db9f16e
draw-row-y-column-x-ink = Linha { $y }, coluna { $x }: { $ink }
# en: d316afce8845f59e541c981d07d81bab22858d00
draw-as-repeating-background = Como fundo repetido
# The contextual bar under a shape, and its words typed on it.
# en: 27bb3dadbebca64cec249a9811a07cd3ea25a520
draw-dashed-line = Linha tracejada
# en: 8953b1fb5c8eeda2158dfd09bde1a766d4b9079d
draw-dotted-line = Linha pontilhada
# en: 6597b9e38708468a6ada223bbd324b34dd9b8d23
common-edit-words = Editar texto
# en: 73a03229ad334f953ab9119481b53f881218d015
draw-extra-large-text = Texto extragrande
# en: a489f3e9ff96e710da6f0dad589e2e4f58ba2dde
draw-gray-fill = Preenchimento cinza
# en: d160e0986aca4714714a16f29ec605af90be704d
draw-l = G
# en: d7f442ef62cb3d9ac929d5c992b5daf0ca7721d3
draw-large-text = Texto grande
# same
# en: c63ae6dd4fc9f9dda66970e827d13f7c73fe841c
draw-m = M
# en: 3142905be6683e711043cf1317f0beb5a495ee4b
draw-medium-text = Texto médio
# en: 02aa629c8b16cd17a44f3a0efec2feed43937642
draw-s = P
# en: 11cc69c6f994eeb6dd90a55a7ce3bbc682544f87
draw-small-text = Texto pequeno
# en: 6e9a379022a3fda2be5039485a0a092130c73f70
draw-solid-fill = Preenchimento sólido
# en: dcfb9c041348e0d62c058f37225ad2185472edc8
draw-solid-line = Linha contínua
# en: b233a397b799e80f21b88a34ae7e30af0528d1c1
draw-shape-in-hand = Forma selecionada
# en: 6be4ddf808de37e8c50aae4f621dd09b03f5a4e6
draw-words-of-shape = Texto da forma
# en: 1737205dd1aad709dc2209b2e892ffb8c4de0fc8
draw-type-words-enter-is-done = Digite o texto. Enter conclui, Shift+Enter adiciona uma linha, Escape cancela.
# en: a2f9d0d16d02a20ef369e6029d9e5929c3d70d3e
draw-xl = GG

# en: aba6eb7da15924b741fdff98ff19be9915cd84f1
draw-drag-to-move-corner-handle = Arraste para mover. A alça do canto redimensiona, a redonda gira. Enter ou toque duplo edita o texto.
# en: 9cacab39109399036915a6b67336853e622472cd
draw-drawing-canvas-v-selects-r = Tela de desenho. V seleciona; R, E, D, L, A, T desenham; as setas movem um pouco; [ e ] giram; Enter edita o texto; Delete remove.
# en: 4421c5912fa5d727f23883b0a69028e195e3717b
draw-tap-shape-to-select-it = Toque numa forma para selecioná-la, ou arraste em volta de várias. Escolha uma ferramenta para desenhar.
# en: 6f72f3cd1255e9bb344a1f9adb5fc64770f07cd5
draw-rotate-left = Girar à esquerda
# en: b75f23d1d0e44603289911e22ad5efd66157913a
draw-rotate-right = Girar à direita
# same
# en: 4e41a56fa9e8996a27760c0b9c78c126b0892d19
draw-pixels-n-n = Pixels { $n }×{ $n }
# en: 6469ebd3a4fdb9e64f402eed612d2bfc0e0bf746
draw-align-center = Alinhar: centro
# en: b25d3dd496584e2c6258aa9c77cc555dfd5988a4
draw-align-left = Alinhar: esquerda
# en: e65f83bdf0bfbca6e0efd3f75baa155ab6652113
draw-align-right = Alinhar: direita

## the Animator

# en: a6b8b600c27ce95ddcf867cfc503564c89fe816a
anim-animation = animação
# The templates: what each motion is, in a line.
# en: ec026663a7e4c23dd850c7f5a96deef71bf8bb81
anim-lift-off = Decolagem
# en: 5d15aaf0784e98385ffc925f574edbf1a0657292
anim-rocket-climbs-away-with-its = Um foguete sobe com a sua sombra enquanto as palavras se elevam: duas formas, dois quadros-chave cada.
# en: 1cc22feeb4a82e33a9fd435fbf7c4a927a0408e1
anim-bouncing-ball = Bola quicando
# en: 567b2c86aa06b4d0133474a39dc6545196754a25
anim-ball-falls-faster-and-faster = Uma bola cai cada vez mais rápido até o chão enquanto a sombra cresce sob ela; reproduzida para frente e para trás, quica para sempre.
# en: 7296aa4a483797a1a82ec05a4598688ca056cd36
anim-loading-spinner = Indicador de carregamento
# en: ccf7f6eb9188fe228da413a1aaf39c5ee4994346
anim-eight-dots-in-ring-each = Oito pontos em um anel, cada um inchando em sua vez, de modo que um ponto brilhante gira enquanto uma página é salva.
# en: 691f884e182237907640c6964bda657a5ffec1c0
anim-title-card = Cartão de título
# en: 56d07df6f27b468d9e3456707110962e1da029c6
anim-red-curtains-part-on-opening = Cortinas vermelhas se abrem na noite de estreia e o nome do festival surge à frente: reproduzida uma vez, para no título.
# en: 1383ce3b8f642f2c5946975ca61e868e4a504819
anim-present-hops-stars-and-hearts = Um presente salta, estrelas e corações balançam ao redor, e a saudação brilha em letras de arco-íris.
# en: fad7f01d931894b10da998319cdc82f1a7d7e4dc
anim-quick-standup = Reunião rápida
# en: 79d688c0e9e1f3c402c3d6bedae252cfdd0b27aa
anim-meme-with-caption-above-and = Um meme com legenda em cima e embaixo, e um relógio que gira e balança no meio.
# en: 7e9b34abf6e91127f94374508015ad795c91268b
anim-build-is-green = O build está verde
# en: 2015347d0927e36755702bf7ae8677fa8d565545
anim-meme-in-two-lines-of = Um meme em duas linhas de fonte Impact e um troféu que entra girando, pousa e brilha.
# en: 98eb193445404588fd801a26b8383def925748ab
anim-flash-card = Cartão de estudo
# en: 864aea3fc448ba5b87612d5e8c4c6dafde49b09a
anim-card-shows-spanish-word-turns = Um cartão mostra uma palavra em espanhol, vira para mostrar o inglês e vira de volta: uma volta em torno do seu eixo vertical.
# en: 23015d1cbacca964e41f5cbb0021ed050964a9ed
anim-weather-this-week = Clima da semana
# en: 8dc082991f9eea4f537ecd34d66858c28b08bcb6
anim-four-days-of-weather-in = Quatro dias de clima em Lisboa, cada ícone vivo: o sol gira, a nuvem passa, o raio estremece.
# en: b8224dd56d927c2c68b1498f39b7a2ed20f88c57
anim-new-year-countdown = Contagem regressiva do Ano Novo
# en: 6b46f602f1762ee9ef676cfb3d455fba6a9a07df
anim-three-two-one-second-each = Três, dois, um, um segundo cada, então o ano novo chega em letras de arco-íris: reproduzida uma vez, para na saudação.
# en: e004a532912502de514d6c1801dcc60517d6007a
anim-flight-path = Rota de voo
# en: 69049056a83981f31dea9f7350b7356570e735b3
anim-plane-crosses-dotted-route-from = Um avião cruza uma rota pontilhada de Nova York a Lisboa, subindo pelo caminho, com os horários do voo acima.
# en: 7de4868fea7340b1b7e0779ba2e81218c703ab57
anim-neon-sign = Letreiro neon
# en: c0cba8072586f9c04d65da0f16b714c865f261e1
anim-cafes-sign-at-night-name = O letreiro de um café à noite: o nome pisca, o horário se destaca embaixo, e a xícara brilha e incha.
# en: fadf71c7ea92e6416fd6d89969f8e78a115cd3c1
anim-sunrise = Nascer do sol
# en: 672c99d7a4f36fb3de226944eb862e3c9faa5663
anim-sun-comes-up-from-behind = O sol surge atrás das colinas e a manhã chega: profundidade, tamanho e um horizonte desenhado a caneta.
# A key is a moment a shape is set at; between keys it travels. The effects (Impact … Blur) are meme looks.
# en: dc6828c6d02be5a4b4480bdf9e7f606c74b5ffd1
anim-animated-gif = GIF animado
# en: c81fe6cce809d8d3f0bacf4a00e1c62251061d39
anim-video-webm = Vídeo (WebM)
# en: e643c3f72a4f8b13abefb3c30793c8dbb2e124d4
anim-animated-svg = SVG animado
# en: 3b906156eac7b4b957d3a83ab79a3846fa2c900f
anim-empty-stage = Um palco vazio
# same
# en: 64fe85d796d8c2eda594dbc0b7b3452a4a2c444b
anim-3d = 3D
# en: fe12532bd63a2e75713ec69be11e92d48e9db3c8
anim-add-key-here = Adicionar quadro-chave
# en: 900aa998d3550d438fc20a414d3938fc3a1630ab
anim-blur = Desfoque
# en: df0e298e356261439795d0d435ce0ce576604c65
anim-depth = Profundidade
# en: 8f25a859269ca51039632dd6bba28fb061cfb8d4
anim-effects = Efeitos
# en: b10a3addcfc5d7372c3a6101402e1f910da21188
anim-frame-n-s-s = Quadro { $n }, { $s } s
# same
# en: 62036a7016ec20273ff717698fbad321c4ff002b
anim-impact = Impact
# en: 4c0a5de85ac9512b6a503ba785c3f369b5cfbda2
anim-key-at-s-s = Quadro-chave em { $s } s
# en: 74adc5789ce92de7bbb5e3d84a287a1ce6d3e7f5
anim-mirror = Espelho
# en: a7b93d2128e820f861fc8dfccd9f5521e89ad21f
anim-mode = Modo
# en: 987e5e1f455e03766d3ef3740947f4db46336d53
anim-moments = Quadros-chave
# en: 76cdb950721642b6b8596d36d5a39f7705028b99
anim-move = Mover
# same
# en: 00706b5e9ede7f2fb6145370efd20ef72969df11
anim-neon = Neon
# en: 781961bc81c25697841ecce5d4d9dad9f6b261c6
anim-pause = Pausar
# en: 5d12bd53552cafc41ca6146c04870df2e1574e13
anim-play = Reproduzir
# en: fa968bd1155bd76231814d479bf070ed96cca9bb
anim-pixel-art-is-made-in = Pixel art é feita na Ferramenta de Desenho; o Animador move formas.
# en: b4a9395d25398654fd5d000e4b82a1d8273339bd
anim-rainbow = Arco-íris
# en: 3d5096b70833fdae355f1ffcf32faf2066123467
anim-remove-this-key = Remover quadro-chave
# en: aa0e7e86b7aa21e9851b9db8b752998918d2b608
anim-shadow = Sombra
# en: b7152342a267362add3c0d7f69f720f7a9c76c9e
common-size = Tamanho
# en: 4a6c11ab8104f8bcbb26155a8f68688d181f8a4b
anim-spin = Girar
# en: 598549d7818087a7d04d49a7b9c00979c8a35c96
anim-stage-alt-arrow-keys-move = Palco: { $alt }. As setas movem a forma selecionada (ou o tempo). Vírgula e ponto avançam um quadro. Espaço reproduz. K adiciona um quadro-chave.
# en: a4277f79218220e03e7d4ebb5b1417cbdff137dc
anim-shapes-in-hand = Formas selecionadas
# en: 6c82e6dd86807ee3db07e3c82bec1ae1ce00b08b
anim-time = Tempo
# en: 4ad8d1291a5b6b81cd03b1408570e1aae781c074
anim-wobble = Balançar
# en: ac906b0770d1cc5e8330907f0063ba444eb3cf5b
anim-now-s-of-all-s = { $now } s de { $all } s
# en: c7f73bb54d928922c3838bb789ee9fb8a5b1eb37
anim-settings = Configurações
# en: 89798935dfbced66a46a24ee534e23bbf5281faf
anim-this-frame = Quadro atual
# en: cac09d8898c2435fb48b3b387ff152da7929eab8
anim-duplicate-this-frame = Duplicar este quadro
# en: 885c46b03eaf682f7c9534f7791ddfc3da84cd6f
anim-frame-earlier = Um quadro antes
# en: 2c3d7664e236cb8254795d8ffd3761741ccfff7d
anim-frame-later = Um quadro depois
# en: bb4f3c806dbc9e6d5247da5b492939d83c90cf2b
anim-delete-this-frame = Excluir este quadro
# en: 406ce96669c44a0f4b79e02af1464b6aa7fbf232
anim-draw-shapes-move-sets-them = Desenhe formas e depois use Mover para animá-las.
# en: b4d477d39704ecbf21ca422aeebffbad5a519fbb
anim-nothing-here-yet-draw-something = Nada aqui ainda: desenhe algo primeiro.
# en: 00f1eed948284854e29d59b2de928756b7f69388
anim-tap-shape-then-drag-it = Toque em uma forma e arraste-a para onde ela vai.
# en: e4cabeb67c10b273fc4a1cfba538ac893c850f68
anim-drag-it-to-where-it = Arraste-a para onde ela vai em { $s } s.

# en: b0d1915925616cc03de525611bfe58839cf5fdff
anim-anything-from-drawing-tool-moving = Qualquer coisa da Ferramenta de Desenho, em movimento: posição, profundidade, tamanho, giro e virada ao longo do tempo, com efeitos para memes.
# en: 739720909d046c563acd15a980c916ae9b0a75f7
anim-back-and-forth = Vai e volta
# en: 7753216f948c789b0cbd5cfb16d1f50c1717383b
anim-forward-then-back = Para frente e depois de volta
# en: e3e7a3833d19706ebf33b2c3baf8e05deeed7bca
anim-frames = Quadros
# en: 0d0b09dfb5d45add0e2f90ec8b193d96ace76d0c
anim-frames-second = Quadros por segundo
# en: 3570d228949889218e4c7fdb4ad8c942753530a1
anim-how-large-shape-is-drawn = O tamanho com que a forma é desenhada: 1× é como foi desenhada.
# en: c028f533678015b6ac2e606a9cafef7e050b11aa
anim-length-speed-and-repeat = Duração, velocidade e repetição
# en: 72f516ede84adba7283e1f7f5fd8eb787c7d33b0
anim-loop-forever = Repetir para sempre
# en: 41b5b25a66d56fd91f645cbe6f83603567c3c480
anim-play-once = Reproduzir uma vez
# en: 368e8081b781aac177fd07c2415b694b1f878911
anim-turn = Virar
# en: b2343125992a36aa775f5740930f717a0d1a76d6
anim-turns-shape-about-its-upright = Vira a forma em torno do seu eixo vertical, como um cartão: de lado a 90°, espelhada depois disso.
# en: dbe0717b0567202674ba26238e862ff18b3ffbbc
anim-turns-shape-around-in-plane = Gira a forma no plano do palco, como uma roda.
# en: df7db1873937e8acd60c26ebf93191ad27b738e6
anim-which-shape-is-in-front = Qual forma fica na frente: a mais próxima é desenhada sobre a mais distante, e a distante um pouco mais escura. A profundidade nunca muda o tamanho.
# en: 2931befb0fbc6bdabcff5b420bf41435e4315548
anim-n-times = { $n } vezes
# same
# en: 4a84fdfdafe66c2c85e3e7d7c434de987984470f
anim-s-s = { $s } s
# en: b78baea4121d1dfde75020adb28737da7ea84e59
anim-frame-back-frame-on = Quadro anterior ou próximo
# en: ad3441e7c85b25bc4c7f46fd051345a6ba241e58
anim-nudge-shapes-in-hand-with = Mover um pouco as formas selecionadas, ou avançar um quadro
# en: fe13ca0956192777b5060b354cf8e5dc5553c328
anim-play-or-pause = Reproduzir ou pausar
# en: d3b310dc90b3cc480984236a80101888836acfe9
anim-first-frame-last = Primeiro ou último quadro

## the Outliner

# The bullet is the line to the parent; a join between any two items is a connection. { $from } and { $to } are items' words.
# en: e8fb468f67bca1564ff499175d1b146c6ccd5d3a
outline-named-label = , com o nome “{ $label }”
# en: 02d7116f49a426f4a9dba7a6582ae90478795f7d
outline-book = Um livro
# en: 8f9c05748f1616a4649174a8917da3ee5f3217e5
outline-decision = Uma decisão
# en: c35876d5fcc88c6a4c142c7c0e391dda3f92ca08
common-talk = Uma palestra
# en: 69d33e95f4f69c18d9591a8529f59a6703fc1f85
outline-empty-outline = Uma estrutura de tópicos vazia
# en: b972f73739624a697a0aa9bdde4289bafc5b6e4b
outline-outliner-ideas-under-ideas-folded = Uma estrutura de tópicos: ideias sob ideias, recolhidas e expandidas, movidas e ligadas; a mesma árvore que uma apresentação ou um mapa mental usa.
# en: 3d47762769e98192ca611ea7fce028e70e16f174
outline-arrow-from-from-to-to = Seta de { $from } para { $to }
# en: 081c7d75d7a6b1052f5643338773de8ea68de0dd
outline-arrows-both-ways = Setas nos dois sentidos
# en: 1e1c0cc8db067d827d10382e4329a748d2e3b54d
outline-as-page = Como página
# en: 16b6e0c696afc500fe76af1de5165a0563e80afc
common-calculator = Calculadora
# en: adab5090ac6a1b7b5420faac7be86c41721ba27c
common-calendar = Calendário
# en: ab732cac31bba434b0b59309a30ce46956dc3d54
outline-cancel-connecting = Cancelar a conexão
# en: 5301648dcf6b53cefc9ed52999aaa92d4603cae0
outline-change-it = Alterar
# en: 1ed0b58d18ef647be5de11840bb929ecc8e36446
common-chosen-items = Itens selecionados
# en: b65463cb6a42a17de514acc4659f7fd331e0876a
outline-connect = Conectar
# en: f2ea879cf86d5519e3459e15ee70080a4a1306ab
outline-connect-from-words = Conectar a partir de “{ $words }”
# en: abfb16b3d00afef63f7ed53ad9ababbf2328b5d9
outline-connect-from-to-to = Conectar “{ $from }” a “{ $to }”
# en: 378e916868a3e40a71abc67a748f7faacc94be85
outline-connection-from-from-to-to = Conexão de { $from } para { $to }
# en: 8f3509b64e0ea82c53329cb49a7756bd1ced3566
common-connections = Conexões
# en: af74f7c5362aaee985bf8cda3dd75fc80751ce51
common-copy = Copiar
# en: 153d7a58b3a3e898fcbdd04c462af308414bd09d
common-comment = Comentar
# en: 849e384559ff16cb2dcddb75cdf0a07437bcc3f9
common-open-this-change = Abrir esta alteração
# en: ba97113463234ae7bc314eae6a172572b35b1b71
common-presentation-builder = Criador de Apresentações
# en: 20dcb3b3184067197035f08a5a3955d51fcd94a3
common-diagram-maker = Criador de Diagramas
# en: 0d84b3e5992959bf9adbeef94468228a5827605f
common-drag-to-move = Arraste para mover
# en: 52db9dc3ff903f6d241a91adcbd83848467106c2
outline-draw-as-mind-map = Desenhar como mapa mental
# en: d95a2ad1202ca3e58d94c9782bdcb1e904afe76f
outline-draw-as-swimlanes = Desenhar como raias
# en: 03683dee41f9db7fad6f8d06c6c6bd776b528ba0
outline-draw-as-network = Desenhar como rede
# en: c01d65d48941d40cf0e4bad6bc84c525d99421da
outline-draw-as-org-chart = Desenhar como organograma
# en: 3159fe421b3221381b3c778dc1c3c26e4540be37
outline-empty = Vazio
# en: 4a66d1480779180159cc25c1c5aa9d760467c6a7
outline-everything = Tudo
# en: 9cf188d3a6779d63b36b10275b0228ae22ec97d6
outline-fold = Recolher
# en: ec898362fe9593764e822dd17c78f1f972c20d90
outline-fold-all = Recolher tudo
# same
# en: ecdda59aea5ee67d7d854c969ccf7f4f4b4a4c54
outline-item = Item
# same
# en: 6f8c7dbc09548197b5d210f514dda19a015102b2
outline-item-n = Item { $n }
# en: 120ee44bec923665b04dc825b0307fe159232ce9
outline-kind-of-line = Estilo da linha
# en: 789062517bc27b8cb5c78b1e88041e5bef69b507
common-launch-plan = Plano de lançamento
# en: 72eee0aaa10010ae7d362761115dfd7e064dd4d4
outline-line-from-from-to-to = Linha de { $from } para { $to }
# en: 2859ccc92143006360893c2a9cb1aaaa13b3928f
outline-line-named-label-change-it = Linha com o rótulo “{ $label }”: alterar
# en: 52d55422c1936db72f18f5b9e960c2719a3560d7
common-animator = Animador
# en: 260ff8ae7182fc851337b6b2fdb25f8cac2b8d47
common-move-down = Descer
# en: 8a58f7b7ea514cbdf9bb23a231ad4d03f0cd0ca7
outline-move-this-item-drag-it = Mova este item: arraste-o sobre outro
# en: b4f57cd0cd5c7d88461c1718646713dea47a36c9
common-move-up = Subir
# en: 5b2d4bd98ab95d9eae0b3c956cbf98aefe9d7793
outline-name-of-line = Rótulo da linha
# en: 3aea913567c437a81d3c153ce49d321f64099651
outline-numbered = Numerado
# en: 89db2d16f087d4e687143e9a0071f77af473f9d8
outline-opml-for-outliners = OPML (para editores de tópicos)
# en: b22f39c9558f672318bf617175bf3daaa236c71f
common-open-in-new-tab = Abrir em nova aba
# en: cdd6290b6b2860663a3ff7c60cbe70af640e9c39
common-outline = Tópicos
# en: d7f6278b9a3a511b82633cbd63a4e86e91bab2d1
outline-outliner = Tópicos
# en: e57362d579b61ac9d08f5012ee0adf6fde22a855
outline-outline-lowercase = estrutura de tópicos
# en: db2483000d154ca9fd74d41fc4e063a4b28faa87
common-paste = Colar
# en: e45795fb6033ae4ecc1e2e3610273fce71a317d7
outline-plain-line = Linha simples
# en: 9580fcbce0c31ceaa47eb583e5f7ce637fdc8a0a
outline-plain-text = Texto simples
# en: 67ea25b11508ee37fa6c09bc9d3a1d6aa9a30f96
common-show-as-slides = Mostrar como slides
# en: 59df6d7de818cdbeb08aa7f083aff96c1bccd1f5
outline-show-as-outline = Mostrar como tópicos
# en: b306a7c32ba84dd4adea8612dccc99c15065eb53
outline-take-away-connection-from-from = Remover a conexão de { $from } para { $to }
# en: e963907dac5cd5c017869b4c96c18021c9bd058b
outline-take-it-away = Remover
# The compound bullet (Paul, 2026-10-15): the statuses a document sets in its head, a status's pill, a due day's chip.
# en: e92aab82fce62899699581b5597abdda8175f2dd
outline-statuses = Situações
# en: bae7d5be70820ed56467bd9a63744e23b47bd711
outline-status = Situação
# en: c206561903295f2cf5944906fdfc55f1e8a5d45b
outline-no-status = Sem situação
# en: 1bcdd54c54c2bbd162c6353f5157804ce2270af5
outline-status-status-tap-for-next = { $status }. Toque para mudar a situação
# en: 4c1aeebc433bcb8eb4b05434619ea3136b785ea8
outline-due-date = Prazo
# en: bfe11361dd8dc7cc66f5cd6f33d394a95c71c96c
outline-due-date-ellipsis = Prazo…
# en: 1cfca97d4ac1000c67f7b345992a5b58b3dac4b0
outline-due-date-change-it = Prazo: { $date }. Toque para alterar
# en: 6cf55f3558276e2eefff5dd41ec206dc9780bebf
outline-remove-due-date = Remover o prazo
# same
# en: 891e9d6d47f1bacfcba2dca1b282afcbcd25d94d
outline-agenda = Agenda
# en: aa73cdd3260a16a41d572c06ee0da42cb4b85286
outline-by-status = Por situação
# en: 0e719dcbe720c315d66c977072f10251b56bd994
outline-nothing-to-do-yet = Nada a fazer ainda. Itens com uma tarefa, uma situação ou um prazo aparecem aqui.
# en: 064c87e25e9cca38db987bafd98c9fc9b3003456
outline-line-to-parent = Linha para “{ $parent }”
# en: 99fec066e5bc2f5acc70261b4b5dd4b171fb491a
outline-arrow-to-parent-item = Seta para “{ $parent }”
# en: e37f9b066587aa06d9d2f6df504727599d9f5e4a
outline-arrow-from-parent-item = Seta de “{ $parent }”
# en: 27228d1a3266064e49da7e3949d339b08473e294
outline-edit-statuses = Editar situações…
# en: 70dfe3298343e43d0c29f07274084a4ce961dd7a
outline-add-status = Adicionar uma situação
# en: 4f9beff18cc6852b012093ba97421788466bb3bf
outline-gray = Cinza
# en: 23376bab580fd3f3d521c66a65a03e7753da54cc
outline-last-status-means-done = A última situação significa concluído. Tarefas com essa situação ficam marcadas.
# en: 7312a31a2c880f2d456663b6f91ad6da980b3a5e
outline-take-connection-away = Remover conexão
# en: 656e5c87ae5cd391807e13c85fb32635c2d441c2
outline-tap-item-to-connect-from = Toque no item de origem da conexão.
# en: 7a717eefe223e502e86655b5bf8eb999b867a9dc
outline-tap-item-to-connect-words = Toque no item ao qual “{ $words }” será conectado.
# en: 6ca2aebe7601f4f49f7f7df1ac23a0ac4a39abbc
outline-question-options-under-it-and = A pergunta, as opções embaixo e, para cada uma, os prós e os contras.
# en: da74cb6baba7a464fd8881af861a8c8d7952aff9
common-trip-planner = Planejador de Viagens
# en: 09ae5dce4d22019190e52d1611d1544becf36489
outline-twenty-minutes-in-three-parts = Vinte minutos em três partes: o problema, a ideia, o que significa; um slide por item principal quando mostrado como apresentação.
# en: 2af9d498f852995329b0033573277dce32d09ba0
outline-unfold-all = Expandir tudo
# en: f5857a77d395db75bc57c2c76b92dc8fa4773053
outline-unfold-n-inside = Expandir ({ $n ->
        [one] { $n } item
        [many] { $n } de itens
       *[other] { $n } itens
    })
# en: 621521f9a8788695ec292cbec54d2792cfdf0a7d
common-untitled = Sem título
# en: 1e65f823e3600c2c4cec7aff6db37af296fca073
outline-view-as = Ver como
# en: 828c360c884f9246750461eea43fee4e42c6b52c
outline-zoomed-in-on = Focado em
# en: 38eca6735f66d186c0bd9c549873e774551dc35f
outline-a-plain-line = uma linha simples
# en: 884abd948f43aba4e5851b71a20e97aed7a6c96e
outline-arrow-from-parent = uma seta vinda do item pai
# en: b1efb9ef91ffdf7d42595fb81fb8b74184a5efbc
outline-arrow-to-parent = uma seta para o item pai
# en: 54406ea0a263efcf4d3204fff2200f7f4d982c90
outline-arrows-both-ways-lowercase = setas nos dois sentidos
# en: 0048342aeabb8b2918689354650579bb2108a957
outline-e-g-owns-feeds-reports = ex.: possui, alimenta, responde a
# en: e7292866259d82c2071011b0e5de8b80407998e7
outline-item-above = o item acima
# en: 973c239ffbd8d0522cea9cfa9e2664d2a96a2e01
outline-this-item = este item
# The templates: their names and blurbs (templates.md says what each is for).
# en: 5c3a8ec4fdc8ab96e7ef9f3a0739b0639c6ca926
outline-company = Uma empresa
# en: 8a7edf5c70300a3c146de3a15b534939e72226da
outline-decision-tree = Uma árvore de decisão
# en: c59b4e8c614eaaf02a0ac81499bc50947192118e
outline-family = Uma família
# en: 3ac1f9e665cb59f3a08ee0fba150dbbf4aab85a8
outline-five-minute-retirement-toast-opening = Um brinde de aposentadoria de cinco minutos: abertura, três histórias, o brinde, cada parte cronometrada em sua linha.
# en: 9ed550a11b44d369413c1b004a5008d3c127a6c1
outline-novel = Um romance
# en: 35c9710d58daeb1aebb2143cfaeda278f0f67311
outline-product-launch-product-marketing-and = Um lançamento de produto: o produto, o marketing e o suporte embaixo, com ligações entre os ramos.
# en: 79fd5c646ff9b077d10357db663c9b7d59acb64f
outline-research-plan = Um plano de pesquisa
# en: 6a1ae380627dbc8fe79ff6a208c76b89d230979e
outline-speech = Um discurso
# en: f081caaa6b5cd7b0858a4a87cc6f81bdb215fd30
outline-syllabus = Um plano de ensino
# en: 5b163ae0d9a3fd9b5ab6a8b6c27374091ceb25de
outline-ten-week-course-when-and = Um curso de dez semanas: quando e onde, um tópico numerado por semana, como é avaliado e o que ler.
# en: 9cea5f42a5742d9eef722836a7a7b59c6a5c0c5a
outline-thesis-two-arguments-with-their = Uma tese, dois argumentos com suas evidências, a objeção e a resposta a ela, e a saída.
# en: e5f2a2c3f76b55d5786f1c311773def62d6920f3
outline-essay-plan = Um plano de ensaio
# en: d926d538e1be8112e81292507985514feac5e4c4
outline-draw-as-family-tree = Desenhar como árvore genealógica
# en: bfef6f97dfb8178f726a96b8861bc2536e8c6fb4
outline-five-days-in-lisbon-packed = Cinco dias em Lisboa, a mala organizada por categoria, com o que fazer antes de sair de casa.
# en: 987acdf86bb6a373c995aa374c004bb21bf2e576
outline-indoors-or-out-for-saturday = Feira de sábado em local fechado ou ao ar livre: as respostas de cada pergunta em suas linhas, sim e não.
# en: 61390a6b5d7d9268827d91b4a818c6a5fbe2011c
outline-no-internet-at-home-question = Sem internet em casa: uma pergunta a cada passo, sim ou não, até para quem ligar.
# en: b431e4b41d5021ff680bdee33aebda8738cec5b0
outline-packing-list = Lista de mala
# en: 013532bb7e7d08afa22a3149f8e74b5ee4d9eaf5
outline-parts-and-chapters-of-book = Partes e capítulos de um livro de ideias, com uma linha sob cada capítulo para o que ele defende.
# en: 5f646cfc8f40ae2515c9d774ae5ad523f524b998
outline-people-and-three-acts-of = Os personagens e três atos de capítulos, cada um com o que acontece nele, ligados onde um personagem muda um capítulo.
# en: dbb00953c7a1565bffce71190cfb90220362c471
outline-question-method-budget-that-adds = A pergunta, o método, um orçamento que soma sozinho, um cronograma, os riscos e as leituras.
# en: 57b065618d9af543d6fcc5085edd94aa723f8403
outline-three-generations-and-next-each = Três gerações e a próxima, cada uma com seus anos, desenhadas como árvore genealógica pelo menu.
# en: 285ec850c11d78bac10f6bfa31b69a37f1b257c9
outline-troubleshooting = Solução de problemas
# en: c126bf3ee80a183d7c300cd69a01e39ab7dd8e53
outline-who-works-for-whom-at = Quem trabalha para quem numa padaria de nove funcionários, cada um com seu cargo, desenhado como organograma pelo menu.
# en: 0c6266451117f0382231513e4c30d38fb976086e
outline-pdf-sections-and-bullets = PDF: seções e marcadores
# en: 32897da2f696f1ddc73da9ef0575827530a80b1a
outline-fold-unfold = Recolher ou expandir
# en: 74341e3c271df3c784e595b804b1f90be0f80429
outline-name-line = Rótulo

## the Presentation Builder

# Its templates: the occasions and a second of each printed format.
# en: 44467d7b18daac8d8100b68ebc482fe0ee0ac9b6
deck-choirs-winter-concert-welcome-both = O concerto de inverno de um coral: as boas-vindas, as duas partes, notas sobre a música, os cantores e a letra para cantar junto.
# en: a816093d69f08b81c457d818e6d1bd72e0915b10
deck-lesson = Uma aula
# en: e2d04797e440ee0933d032a29cfbfad5edbc99c7
deck-lost-pet-poster-in-red = Um cartaz de animal perdido em vermelho: o nome, como ela é, onde foi vista, um número para ligar.
# en: 4d44cafa1d032ca3ceda90fa9830717ea5cf8491
deck-morning-workshop-schedule-checklist-of = Uma oficina de manhã: o horário, uma lista do que trazer, os passos e para onde ir depois.
# en: 7dc13283809d7ed9c506873aee1486fd988cfe5c
deck-pick-your-own-farm-what = Um sítio de colha e pague: o que cresce quando, como funciona, os preços, o celeiro e como chegar.
# en: b822b42bfed453711aed6a262083b2a7aef5cd89
deck-pitch = Uma apresentação de venda
# en: a9964d2d4aae75e70e2e8dace25022b6679f25d7
deck-product-in-sentence-what-it = Um produto em uma frase, o que faz, preços numa tabela, as datas de lançamento e o contato da imprensa.
# en: a46e6eb74ae783d7eb35ae76afc5ab984683886f
deck-trivia-night-in-four-rounds = Uma noite de quiz em quatro rodadas, uma tabela de pontos e as respostas no último slide.
# en: efebc637859160a6f694e66576eebb294de14712
deck-residents-meeting-about-new-playground = Uma reunião de moradores sobre um novo parquinho: por quê, o que se propõe, o orçamento em pizza, quando, como opinar.
# en: 02e7a62fc65ed26cb0751706a5ea8f5783414eda
deck-science-lesson-on-chalkboard-aims = Uma aula de ciências no quadro-negro: objetivos, o que já sabem, o modelo, uma verificação, tarefa de casa; as notas do professor sob cada um.
# en: f3a66c7b2a6ebda85ea74938fce4c397eae2a131
deck-seed-pitch-in-eight-slides = Um pitch de investimento inicial em oito slides: o problema, o produto, tração num gráfico, o negócio, a equipe, o pedido.
# en: aab8da6eadee157bba3937e9dc00741cfe48b13f
deck-bike-shops-quarter-for-its = O trimestre de uma loja de bicicletas para seus sócios: receita num gráfico, acertos e erros, os números que importam, o próximo trimestre.
# en: d0fa5e5696edaf949dfe9e739a7a2eef0d433ae2
deck-small-story-in-panels-about = Uma pequena história em quadros sobre emprestar algo a um vizinho.
# en: 6c1ff81a2445a9eab1616588060b483cd5b6cde8
deck-twenty-minute-talk-with-speaker = Uma palestra de vinte minutos com notas do apresentador em cada slide, um gráfico dos resultados, uma nota de rodapé e as lições.
# en: 1a2fac58a0b80e771b6d2e526e7d3fee2cf6ef85
deck-badges-for-conference-each-with = Crachás para uma conferência, cada um com função e origem, no visual Oceano.
# en: 7aa6a43fffd387b34fc7d06c7845de3f5bef745a
deck-comic-umbrella = Quadrinhos: o guarda-chuva
# en: 1796880ad702715de60aad7227c9bdca655f0fff
deck-concert-program = Programa do concerto
# en: 3843bc86872f81764fe670a10bd1192b5a78018c
deck-conference-badges = Crachás da conferência
# en: cae2fc32956e250bfadb1c6411ff593e325cf580
deck-conference-talk = Palestra de conferência
# en: 27fa527134938f2343573a9c4485c57bc7e6167e
deck-farm-brochure = Folheto do sítio
# en: 6bd753630675cfdfe68c546580b14419bd8e80a4
deck-lost-cat-poster = Cartaz de gato perdido
# en: dd7cf099a356a9e69908104ae2d8c2743ba41fb7
deck-product-launch = Lançamento de produto
# en: 68d708c4452b9eaca2d5d38e9d0a5848059fd138
deck-quarterly-review = Revisão trimestral
# en: ca40a6181df561c65b71e9ebdf580ccae6b007b7
deck-recipe-zine = Zine de receitas
# en: 02bfd82260b75fe685e4e972cb9a3ae9b0a42f5f
deck-seven-soups-for-cold-week = Sete sopas para uma semana fria, uma por página, em um zine dobrado de uma folha.
# en: 44b5c7f041391d8b41a8ba365b6f13522877b478
deck-their-story-for-reception-from = A história deles para a recepção, de como se conheceram até o pedido, com uma linha do tempo e um agradecimento.
# en: 2aaeb944a6b05f452d512dc7dd5220adeee294ea
deck-town-hall-notice = Assembleia de moradores
# en: 14444c384d263fff25ba48b195abb55def791b75
deck-trivia-night = Noite de quiz
# en: 0377beb012ed13e1986227ef8915aeab709ad5d9
deck-wedding-slideshow = Slideshow de casamento
# en: f34f4184c545fd4fec60bbc441ead88d1f1fdd1b
deck-workshop-agenda = Pauta da oficina
# en: e4c8d951f1cc300d96873c7cfc850ad0f0ddaab4
deck-presentation-lowercase = apresentação
# same
# en: 1e35470a39e5b3ddca4d3b585c9011db9b4c4dc6
deck-slides = Slides
# en: 5075541433d31fb8cf207ced97577686ac3fe961
deck-chosen-slides = Slides selecionados
# en: d7935967cfd3de8f11b33801800bece8d90cb55f
deck-move-this-slide-drag-it = Mova este slide: arraste-o sobre outro
# en: 19926fc5c47a7a39dd1435da06e3fc4c027458ea
deck-slides-titles-bullets-two-columns = Slides: títulos, marcadores, duas colunas, ícones grandes, outros documentos num slide; ou um zine, livreto, folheto, quadrinhos, cartaz ou crachás para imprimir e dobrar.

# The layouts, the transitions, the formats
# en: 7509c5747e5db3dfa3373afc42eca9f5b27a8599
deck-bullets = Marcadores
# en: 8d8f0f25822179c33b917613ec2d022ef593c340
deck-two-columns = Duas colunas
# en: 1d6bece457daf37f906239468dadfdfb619adb98
deck-big-icon = Ícone grande
# en: 5298d08bb7ae7d01f4efcdbb94ff03fc487fd11c
deck-fade = Esmaecer
# en: 38d13bda5c40afc32d629f81dec6c156cbea328e
deck-cut = Corte
# en: 38d13bda5c40afc32d629f81dec6c156cbea328e
common-cut = Recortar
# en: a5d5b46a7720824b51da4be0af97f5cfd1168cd0
deck-slide = Deslizar
# same
# en: 9b3cbed5c490c07473546a88768ba29b787e9e52
deck-zoom = Zoom
# same
# en: d4ff278598ebbd3f36cecf27e68c66de49d2f62f
deck-zine = Zine
# en: 8ef5c45547ec6440e6dde4870e3f92d6c08dfbaf
deck-booklet = Livreto
# en: 80dceb58c1f9daca0ebaa066d80e670cfdf1123e
deck-brochure = Folheto
# en: 5549c5222b1b1eb52e37ae3542dcc0f7cb9fd376
deck-comic = Quadrinhos
# en: a33539ca77a6c42fd7a1e50aef1516b3a87d7c85
deck-poster = Cartaz
# en: be13a787e958beeb3139d8e1b3ebc2b879732db2
deck-name-badges = Crachás

# The themes (the Look menu) and the icon colors
# en: 34118050b206b7ee3e5bcb8e4adbe8c17630020d
deck-plain = Simples
# en: b6369ed60eb9bda1aa642868ddfb5053547f0206
deck-boardroom = Sala de reunião
# en: 39973be20679a94e4c998a58c0f6c76daaf6cd11
deck-ivory = Marfim
# en: 558287ddcc3557b09ec00ca17b3e4be7e6645858
deck-midnight = Meia-noite
# en: 220c98deb1482e5b5361b123b929ee8e4ac1e18d
deck-graphite = Grafite
# en: 79141e063e10bb80a7b799878f12312eb89fbafd
deck-confetti = Confete
# en: 181bcd5760fd32163554c899301a30b2cd381cf4
deck-sunset = Pôr do sol
# en: 76022a00a16b0482beec04274945ed192a931410
deck-ocean = Oceano
# en: 07a59415416c4f5915d5efbe6319ca69450f0a77
deck-bubblegum = Chiclete
# en: bc727a101b60bbc2b4f96365ecf1ee4bd1db685a
deck-arcade = Fliperama
# en: 5efe442a0ed9b1e51ec7e85696d66d6ac3db83a8
deck-chalkboard = Quadro-negro
# en: 5f941ab65fbabe87f41cd73c9136f5a4c97087e8
deck-fun = Divertido
# en: 0bd48966c3fe51c025c34a472af7fac64b2292dc
deck-themes-color = A cor do tema

# The bar
# en: 4e9f7a31eef4c69e0aacb643f6856372cd6e3247
common-present = Apresentar
# en: 3c47e73f6a8bcb018bdbe91d9312e8e1777050f7
deck-see-sheets-to-print = Layout para imprimir
# en: ca742a9ecf2f35a59704398ead009f1d8e554a0c
deck-back-to-pages = Voltar às páginas
# en: 442250df38e5e516ff1c2ce97d051b8997c7d976
deck-headline = Manchete
# same
# en: 1cd715cdb2322da76e4ce7f490064782c83337b2
deck-layout-layout = Layout: { $layout }
# en: e85e5488b4184d6cfb4c0aa36e169a271068ec0f
common-look-theme = Visual: { $theme }
# en: 896afdc59964bf4da2b261b6056d23286d186427
deck-transition-transition = Transição: { $transition }
# en: 438dcf262325319835f0d0aefa8a4ecddaf49a16
deck-format-format = Formato: { $format }
# en: f16eadab2a72ff13044cc806dbcf2c117b32244f
deck-printing = Impressão
# en: d5939283a7a53a72f09e4f327bc22f2872b64257
deck-one-sided = Só frente
# en: 256dd8b8869a6c72f553a2905aef393f2b39df0d
deck-fold-and-cut = Dobrar e cortar
# en: 8cb849ee6e612fbad8641d053d8e66b2ba560a1b
deck-two-sided = Frente e verso
# en: b82a2c3204554a9c0a82b44aa7eb5f94916b1c13
deck-cut-and-nest = Cortar e encaixar
# en: 6e19d7b7deffd2974f632ec3e697646de978130e
deck-end-with-qr-code-of = Terminar com um código QR desta apresentação
# en: 0c7dca360d478b76246b0ddf594aed2299af3ef2
deck-move-slide-up = Mover slide para cima
# en: 8e87a8ca3749be93e307f172d62814c1b58865b4
deck-move-slide-down = Mover slide para baixo
# en: 3a260e90c0d893d60ed227c10bfade84b5a2adef
deck-delete-slide = Excluir slide
# en: e984a8f80b4d34ad2ca73e2a3a432a6a08a6db27
deck-move-page-up = Mover página para cima
# en: 21c3799bf3525e9642bab926aa4f81f07a5d8a0f
deck-move-page-down = Mover página para baixo
# en: 260b69625056e26e4029491cf672306054bf10a6
deck-delete-page = Excluir página

# Insert
# en: fffd75e48f61364f8486681ac4213184abd2373f
deck-bullets-slide = Slide de marcadores
# en: 6e281f49affc0fc305e572fc6d08a6ca82a597a1
deck-title-slide = Slide de título
# en: 8401be1cb1b1122b954639aeea6e348e2c709b23
deck-two-column-slide = Slide de duas colunas
# en: ecca8f3f7107aaa37ae2674734c101faac7e3e11
deck-big-icon-slide = Slide de ícone grande
# en: fb06270f7c212baabc8749ffc36e49dc8f321548
deck-page = Página
# en: 31f820710f9d6c3e03e8b9e5996902c45a8816da
deck-title-page = Página de título
# en: 9b0d34e9841a2c5fa15e4c9e68c01f338dc34930
deck-two-column-page = Página de duas colunas
# en: cfdc49e689f75ddfc0372d83f7c9a396b6616dd8
deck-big-icon-page = Página de ícone grande
# en: 17a4bbb4cefcb0a1fccf38f1c561b2a18fe44456
deck-four-more-pages = Mais quatro páginas
# en: a59879f8796236335931a0b95f1cb1a1db39e210
deck-on-slide = No slide
# en: 9bab04556dc2a912d86a00f7b4dcd7c540468b8b
deck-on-page = Na página
# en: 600584c2d5ccb97c0c0c424d9f32d6b102fcb040
common-pages = Páginas

# The canvas
# en: 028137d1d6f1cf21777ce8a83b467b80e04a6168
deck-add-icon = Adicionar um ícone
# en: f68895d5ec9c6f1865e9ee69f1d423cbfd251599
common-change-icon = Trocar o ícone
# en: fd8de0a92eedac5ccdf6c587b3ae177b97da0ae0
deck-pick-icon = Escolher um ícone
# en: 3805391efb1ea53cff43e62a0dc134be9b14bd8d
deck-left-column = Coluna da esquerda
# en: e8965b7c19d1ad62de75e624088e40b37d16f206
deck-right-column = Coluna da direita
# en: 58952208e1b00c3e046eab00b1e20bb448262df9
deck-one-bullet-line = Um marcador por linha.
# en: a32090c9358d8e112f4074c11a76811a50d53d5c
deck-one-bullet-line-tab-steps = Um marcador por linha. Tab recua.
# en: f8948a4a523b4312c5567f9cff1f6788c757998f
deck-line-or-two-under-title = Uma ou duas linhas sob o título
# en: 236bcf1c6a83d3b0f85a065c777d7948b22a0c22
deck-what-this-page-says-type = Texto da página. Ele diminui para caber na página.
# en: e80e281dac24d9c4c3f60dcdbf8700e9603b825e
deck-panel-line-what-is-said = Um painel por linha: o que se diz | a legenda. Ícone adiciona uma imagem.
# en: 3d6e76c9325034deb76b92c8cc47a2d3c22fcdf3
deck-speaker-notes = Notas do apresentador
# en: f0ea152b4f68c54e5bc3476bae70301bc7fb2523
deck-n-total = { $n } / { $total }
# en: 3b73ff036c4ba5dc509f9a2e55189b33fc8013bb
deck-document-on-slide = Um documento no slide
# en: 800ddde9b84d77765694212f6af1a9ed4329c77c
deck-remove-from-slide = Remover do slide

# The rail and the sheets
# same
# en: 7e4475e68efd3a93e2aa3ad794afd9388b4c89d1
deck-slide-n = Slide { $n }
# en: 5f78f871f6b48ae876a1dbe89a5b8bff6f6b9849
deck-front-cover = Capa
# en: 95842f717432a63230077bc5ea48addf5bc52947
deck-back-cover = Contracapa
# en: 10e4725d5544e065501162abcf8a53b94451df0c
common-page-n = Página { $n }
# en: dd19f9887573a9f06294de48329bfb1b3a5ad273
deck-front = Frente
# en: 6f453fd2a404a86955b0f23219d84f2bcb4e7d06
deck-inside-left = Interna esquerda
# en: 4fe87c5667532867fc721531b92a7ca6b391eb8a
deck-inside-middle = Interna central
# en: 3e654f345b202e7b158b2c61ff91fe55b0d3d46d
deck-inside-right = Interna direita
# en: 418bf9a5530258c65b3dbc1f932667dafa01469c
deck-inside-flap = Aba interna
# en: b52b36b7269fbfc58ec24bb724691951a3decbe8
deck-back = Verso
# en: 3369aa225b34e01144a4c49dd350db04732a2720
deck-badge-n = Crachá { $n }
# en: 9cc25309d07de0adfb989faaaaa74f7cb5a06e38
deck-last-slide-added-for-you = Último slide: um código QR desta apresentação
# en: 03c90c8e6a7e028c2e9caeadc1961fb5c0ad4e57
deck-ends-with-qr-code-of = A apresentação termina com um código QR para que o público possa levá-la. O botão QR desativa isso.
# en: 13c7cb226b093919972f5e423aeb0abae93960cf
deck-qr-code-of-this-deck = Código QR desta apresentação
# en: 5d5bc5601280c776405941347bbf7e9c63dc3954
deck-sheet-side-n = Folha, lado { $n }
# en: 1982f74c2102a55783a4774ddd4895dc7fec26f0
deck-cut-along-dashes-this-half = corte nos tracejados · esta metade vai por fora
# en: 0fc0c2932d66df46e1af55ac50d98be2bccd63c3
deck-print-on-back-flipped-on = imprima no verso, virando pela borda longa
# en: e0226944c5e9e4df97a3bf718ac488a8a51118fa
deck-cut-along-dashes-fold-along = corte nos tracejados · dobre nos pontilhados
# en: b0ccda7ec0d37c14d00e5e9f57eeadcb1045ebd7
deck-print-it-double-sided-on = Imprima frente e verso em papel carta, virando pela borda longa, em tamanho real. Corte nos tracejados, ponha a metade de cima sobre a de baixo e dobre as duas juntas ao meio.
# en: 7d7f71d31c8968c0555f49f9430133796d626c4f
deck-print-it-on-one-side = Imprima em um lado do papel carta, em tamanho real. Dobre ao meio no sentido do comprimento, depois em quartos; corte os tracejados do meio; junte as pontas e dobre como um livro.
# en: ce30358159a7953f092af19e48f7dad47608c83d
deck-print-it-double-sided-on-letter-paper-flipping-on-short-edge-at-actual-size-stack-sheets-in-order-first-on-outside-and-fold-them-together-down-middle = Imprima frente e verso em papel carta, virando pela borda curta, em tamanho real. Empilhe as folhas em ordem, a primeira por fora, e dobre todas juntas ao meio.
# en: 96bf1a2ba3e6d649669efc225b3104521735ff25
deck-print-it-double-sided-on-letter-paper-flipping-on-short-edge-at-actual-size-fold-right-third-in-then-left-third-over-it-front-is-on-top = Imprima frente e verso em papel carta, virando pela borda curta, em tamanho real. Dobre o terço da direita para dentro, depois o da esquerda por cima: a frente fica por cima.
# en: 6d4cc8d4405840522000283a7e419c1c93e89392
deck-print-it-on-letter-paper = Imprima em papel carta, em tamanho real.
# en: f81a8cbfa80cae20e64c2c1dd92fec6cfefba6c9
deck-print-it-on-letter-paper-at-actual-size-cut-along-dashes-six-badges-sheet = Imprima em papel carta, em tamanho real. Corte nos tracejados: seis crachás por folha.

# Presenting, and the closing slide
# en: 6e875951a6f9aa1374d93572de657c12ded57355
deck-presentation = Apresentação
# en: 50f94286ba30706a19070d3ec0a0c8d34d6cf6eb
common-previous = Anterior
# en: bc981983e7f547dc62e19a1e383acfe00782a6d5
common-next = Próximo
# en: 10225bffa1614015caa499978578b424eb0ee56f
common-stop-presenting = Parar de apresentar
# en: 1380030776f8bb0e462fd6e828a563e49da50652
deck-slide-n-of-total = Slide { $n } de { $total }
# en: 70440046a3dc2e079f23ee1c57dfa76669b732aa
common-notes = Notas
# en: bd0dad7cbf71b13b2e545d8ce477027ffc106b45
deck-n-hides-them = N oculta as notas
# en: 45c44dc2566819f835fd788e2b7a6c5bee5177c4
deck-take-this-deck-home = Leve esta apresentação com você
# en: acc1edc431e346786fab17d4f10e195ca72257d6
deck-take-this-deck-home-title = Leve esta apresentação com você: { $title }
# en: 7fc2d8c7fd4164039149b5a9f2063ddf7ab9d76a
deck-scan-code-whole-deck-is = Escaneie o código: a apresentação inteira está no link.
# en: a0f82f698bc01f5dc90c760db684589e2d8277eb
deck-a-qr-code-of-this-deck = Um código QR desta apresentação

# Downloads
# same
# en: a149055ecee5f95be2951f0b5454f3d1ef47c786
deck-powerpoint-pptx = PowerPoint (PPTX)
# en: 7660a22bdc9507edd353dd61198b9aa86488d936
deck-picture-of-every-slide-zip = Uma imagem de cada slide (ZIP de PNGs)
# en: 98a41f54e049532b6032b88d7656348adc178c2a
deck-animation-of-deck-gif = Uma animação da apresentação (GIF)
# en: 3bab526d831e1024e6f8e7d197f9c3d72cc4f0e4
deck-film-of-deck-webm = Um vídeo da apresentação (WebM)

# The templates
# en: e5604bc465a212ad3d7f4e13ed282f030d9d3a6b
deck-title-agenda-three-points-with = Título, pauta, três pontos com notas para o apresentador e um encerramento.
# en: 60c974074604818e661eff7940285669d1496647
deck-status-update = Relatório de andamento
# en: 34714be3698c31c72afb1d4d4b8a7b0c69f30fc5
deck-done-and-next-side-by = O que foi feito e o que vem a seguir lado a lado, depois riscos, depois pedidos.
# en: e946db45d2689df95cbac9f8137664409c51f5d8
deck-proposal = Uma proposta
# en: 52ab7599cc26432ef9b492b401d04eee1ca5e699
deck-what-you-heard-what-you = O que você ouviu, o que propõe, quando, quanto custa.
# en: b8e1f28fed63f996c8915470a7ee9ce8aef9b75f
deck-eight-small-pages-from-one = Oito páginas pequenas a partir de uma folha de papel: imprima, dobre e corte, ou leia tocando no celular.
# en: 31b11edde49cd1bd80a198f240426c5b2d8cd65f
deck-booklet-of-half-letter-pages = Um livreto de páginas meia-carta, de oito a vinte, diagramado para imprimir, encaixar e dobrar.
# en: ae07389f7b537dbd7eb3007d3f2b36ca3c35c404
deck-trifold-brochure-six-panels-on = Um folheto em três dobras: seis painéis em dois lados de uma folha, cada um onde a dobra pede.
# en: 88c71dbca35b2e7c498adce21174cb1102af384e
deck-mini-comic-panels-with-picture = Um mini quadrinho: quadros com imagem, balão de fala e legenda, dobrado de uma folha.
# en: e610bb7f6eac1dd5622723ccc779e31e9d9ed190
deck-poster-or-flyer-headline-and = Um cartaz ou panfleto: uma manchete e poucas linhas, tão grande quanto uma página permite.
# en: ec024ffdc152af00e77f7219a5293545bdd3bb65
deck-name-badges-for-meetup-one = Crachás para um encontro, uma página por pessoa, seis por folha, prontos para cortar.
# en: 9a51ba7142888f3e0199896de291a1fb4b4298f1
deck-edit-this-deck = Editar esta apresentação
# en: d5947c525ed0d53dce794385a2cc1cd6e2459dbd
deck-new-slide = Um novo slide
# en: 720856fcb53d62f79a364c36d8cd2314121430a6
deck-presenting-back = Voltar (apresentando)
# en: a212c73bb85a53b57609d239c50f170773e07d77
deck-presenting-next-line-or-slide = Próxima linha ou slide (apresentando)
# en: e53a09169fa399b79b5b814de5e65669714f9165
deck-presenting-whole-slide = Slide inteiro (apresentando)
# en: 7722768d8b861ddedb1f6400352985ca0cfd4a08
deck-slide-before-slide-after-on = Slide anterior ou próximo

## the Calendar app

# en: e4ffacba5591440a14a08eac7aade57c603e17c0
cal-calendar = calendário
# A span is an event on the calendar or a task on the schedule (the Gantt view); { $every } is "Every week" and the like.
# en: 11fcad4bfe2782393e5d2ac5e04d65349890ea94
cal-name-yours-say = Um nome (o seu, por exemplo)
# en: e288d42e3bba2f9fc3b7f2287d2ea4f141e72236
cal-schedule-phases-with-their-tasks = Um cronograma: fases com suas tarefas embaixo, quanto cada uma avançou, o lançamento no fim.
# en: f0424f3e15f33d07de80ddfd02a4b56f047767d7
cal-week-earlier = Uma semana antes
# en: 5e63d8681fdc3170ed99fc3abcc3668620f299ca
cal-week-later = Uma semana depois
# en: ab455a2fb151da1c7d0c39c7534c2f935e028ce9
cal-weekend-of-sessions-at-set = Um fim de semana de sessões em horários fixos, com um show depois da meia-noite.
# en: 114574336ac7883aebd0653b3fc5e82f9262dc86
cal-all-day = Dia inteiro
# en: cbf28df446643f9968f7fe68968bca51be5cf792
cal-chart-scrolls-sideways = Gráfico (rola para os lados)
# en: a13d5b9d3da48c8bade3d645e0de9a9bb812c648
cal-color-for-new-color = Cor para novos: { $color }
# en: f6bb0f468a8569c67b3d6826e57e62c5500c3681
cal-days = Dias
# en: b50e483c45f8f17795b63f822127ff0171086900
cal-days-and-times-on-month = Dias e horas em um mês, um ano ou um cronograma, em qualquer fuso horário.
# en: 9ccd3e7bb11493f1e93950f7db9148a4794037b7
cal-done = % concluído
# en: a7028454f240815938eaf701823b7d55dbaf98a9
cal-edit-event = Editar evento
# en: 8a4d4e6eb9a367d616b8a4cbfa2792068482e884
cal-edit-task = Editar tarefa
# en: 99570f85bb2bae0dbe3e8f2f3d6d6f765ee7c47e
cal-choose-task = Selecionar { $task }
# en: 72b4644a41881ce4e156ce3283119c74f598cbea
cal-day-earlier = Um dia antes
# en: 8d6915ee723c8b3c01f29002cfed7d597d56c2c7
cal-day-later = Um dia depois
# en: 66a755ea0d935aeac763da63deebb69b0eb54ba9
cal-dates = Editar datas…
# en: a2bb9d34b8a1a79665858d354585cf147e0dee4e
cal-end = Fim
# en: 89d10cd6c1e1437d6318d6fbb25a40e0aaaddd34
cal-end-date = Data final
# en: cd7800da7f4ff94a0e14445d7f94b6345d1b7b8a
cal-end-time = Hora final
# en: 91856dcb7d93f9c6725649160ab6abe379d8e5c9
cal-ends = Termina
# en: ad8919ace091b14011c6439cfd5e1707b58f5abd
common-event = Evento
# en: 3b2eb5131055ad07ac1d08de2f11f900286a51b5
cal-every-day = Todo dia
# en: 7f3932f9cb96cb99072771c992c0ce3c0b342bfb
cal-every-month = Todo mês
# en: 043058e2050c0345ef7aac78bd9025d3adce099a
cal-every-week = Toda semana
# en: cea537cd72239840db0466ba29562d222299f7ce
cal-every-year = Todo ano
# en: 557ea666ac9eafe1543ea9c4423073c8be815d79
cal-family-calendar = Calendário da família
# en: 05061b43a7c1a210598d8a217347a96fdb45df8d
cal-festival-weekend = Fim de semana do festival
# en: a3f5851f7cb29b64859b01ec6429ea85811bb192
cal-how-many-times = Quantas vezes
# same
# en: 834c5ef85d6fd469b8be75d8685faf6f9e84eaa7
cal-icalendar-ics = iCalendar (ICS)
# en: 4bcc328bf3b5b886738db678a175936615491289
cal-its-own-zone = Fuso horário do calendário
# en: 2a177256a408fa4fc557b301041589b798826d70
cal-last-day = Último dia
# en: 58ef633830b461aa76bf4ee90e3b2831ff588508
cal-lessons-birthdays-and-holidays-color = Aulas, aniversários e feriados, uma cor para cada pessoa, os compromissos semanais se repetindo.
# en: 7c7f5d049fad2569721d446c4a811f9bd5da5393
cal-level = Nível
# en: 082bc378cd60e17a38d99898b21955299c5b60c8
cal-month = Mês
# en: 770d509550265dba792aa81868b856eb67225e41
cal-my-zone = Meu fuso horário
# en: 80c3052d33ccdee15ffaaa110c5c39072495fe63
cal-never = Nunca
# en: 2ef3795c979293106a6ccf13359d732165fb660a
cal-new-event = Novo evento
# en: 25d3553217b2058be97b5339fbe6a576cfeb6856
cal-new-event-on-day = Novo evento em { $day }
# en: 17b2b838c5ce22c961a36736534a5029d6ba0087
cal-new-task = Nova tarefa
# en: 8abf7cf1d0b36ff16ebbe26b8285a65d9d1582f6
cal-next-month = Próximo mês
# en: 22c6f667e4103029954aa28d43a1d4888122b35f
cal-next-year = Próximo ano
# en: 1562a21cadb04e59b670cb3e32fb54f1777db699
cal-no-tasks-yet = Nenhuma tarefa ainda
# en: 3b2069a4f745374e50f8992752888822ce851db4
cal-no-tasks-yet-insert-task = Nenhuma tarefa ainda. Insira uma tarefa.
# en: 855dec4a50f5117b51b7f32b59771f28855942ac
cal-nothing-on-calendar-yet-tap = Nada no calendário ainda. Toque em um dia ou arraste por vários.
# en: 27d7bd5f744f76fc1ad85bbe975e9fdca473eaeb
cal-nothing-this-month = Nada neste mês.
# en: 46a299215300b3a0de6931f926bc6b0f2283eb99
cal-previous-month = Mês anterior
# en: 2f866c70871d37f90c24fefa28d87cc19d8850c3
cal-previous-year = Ano anterior
# en: 580110a84277d369b216be5a01a5ba50868d4d3f
cal-project-plan = Plano do projeto
# en: 6ae5ee3e66205a8b1a41c80c4db0dcc982e50f44
cal-repeats = Repetição
# en: 0a8adac9d6d5f4d14ee887d196cd8618f0f3391a
cal-schedule = Cronograma
# en: e7fe53f0503eb82f8c80f9b233fa566339a9f9e8
cal-show-times-in = Mostrar horas em
# en: 952f375412e89ff213a8aca383d18e5691354347
cal-start = Início
# en: ff99f5b5f7948dfa71fd545b3d99f5f00856ea29
cal-start-date = Data inicial
# en: 88d8206d586abe4c8e35c8e9adcc649d07c99a1e
cal-start-time = Hora inicial
# en: fc612a2fcc722bde9d98ae18bea42764812b6784
cal-starts = Começa
# en: 0e648419ea806b0cc4db81617f95870a094f3639
cal-stops = Termina
# en: 480b9be2834a2278919632171f788a9a80d5d743
cal-same-dates-as-gantt-chart = As mesmas datas como gráfico de Gantt
# en: 7ea6dec71584012ab4044cc464dc601741ff2c50
cal-this-calendar-is-written-in = Este calendário usa o horário de { $zone }.
# en: e10c10f818ac8e510b74062cde201eae4e8d8c66
cal-this-calendar-names-no-time = Este calendário não tem fuso horário, então os horários aparecem no seu ({ $zone }).
# en: 1b4785331db3b08cd8e3cfa4bd36216731a79e54
cal-this-month = Este mês
# en: eea79afd832854a3b24153b928ee9c62c7457dbe
cal-time-zone = Fuso horário
# en: bf5efde33adface92f37d1888e904ab70c9ce272
cal-times-in-zone = Horas em { $zone }
# en: 650642b1d6b4b1ecc4ad7d38bbdf110d582c4baf
cal-times-or-on = vezes, ou até
# en: 69bd4ef9fbd0894a22759c3766b859defbdedbc8
cal-view = Ver
# en: 97211a8888128314d9ca34d1005f08cb83ed5d9c
cal-what = O quê
# en: 879e32326c5217968ac8e3a14e4a8a5214957264
cal-year = Ano
# en: 6189fbfe149a418e2f6d1af4dd71b04f6aa0c50e
cal-color-stands-for = { $color } significa
# en: 63e5df0eb2fcd351c1d31f23cdf3bf4816e3def5
cal-every-until-date = { $every } até { $date }
# en: 519c383aaa892cfff62e992bb947ec79ed5dd57d
cal-every-n-times = { $every }, { $n } vezes
# en: d69842d42eceddee8c62019d22d4f7ca383cf847
cal-n-days = { $n ->
        [one] { $n } dia
        [many] { $n } de dias
       *[other] { $n } dias
    }
# en: 0cf851711322b556de4e3e932cdf083d7444c723
cal-n-done = { $n }% concluído
# The templates: each name, then its line on the home page.
# en: 71428a822d08efae1d13babd6073592abec99d1f
cal-bakerys-posts-and-newsletters-through = As publicações e boletins de uma padaria durante o inverno, uma história de advento por dia.
# en: 91dad831b9be334af672cd6052e37dedde16d06e
cal-youth-soccer-season-practice-every = Uma temporada de futebol juvenil: treino toda semana, jogos em casa e fora com suas cores, o mata-mata.
# en: d7bad656f3b06c3ee989a1f2960214ee15b2f788
cal-small-teams-time-off-public = As folgas de uma equipe pequena, os feriados e o recesso de Natal em um só calendário.
# en: cd6036648af6d0d5614f0ec65eb732300281e059
cal-community-garden-plots-year-when = O ano de uma horta comunitária: quando semear, plantar, colher e podar, repetindo todo ano.
# en: 1b04e3c7d585a3d6297852d158919c9833538a01
cal-fall-term-from-first-day = Um semestre letivo do primeiro dia até o Natal: recessos, clubes, o passeio, a reunião de pais.
# en: f80b28faa22109c4d14cf7eb7994768abca09ca8
cal-bills-and-renewals = Contas e renovações
# en: 2223281ed9222907f9d00ef35ab71df263d06e46
cal-conference-agenda = Programação da conferência
# en: 87695adec8581b20111f35794592bb162c32e800
cal-content-schedule = Cronograma de conteúdo
# en: 072b8e4f3e23cdd58cf0a4b3f5c47437127f131b
cal-editorial-calendar = Calendário editorial
# en: 26f861d8db0e97575e814ce9799eaf1bcddec28b
cal-every-autopay-on-its-day = Cada débito automático no seu dia do mês, as renovações anuais e os prazos de impostos.
# en: 2185215436152ae5c1d9429385551e46587c7af8
cal-garden-calendar = Calendário do jardim
# en: 624b49bb82a8487f3ff77d2098b88b1e1ceb6695
cal-vacation-planner = Planejador de férias
# en: 1ceb786961989ab69eda934e08645ecb19fe5357
cal-league-schedule = Tabela do campeonato
# en: 5a94fcfb3e67abfdd4e3bab4c3d9a2683801245a
cal-school-term = Período letivo
# en: 2f88af7308e60cbfbe5482a13acec0983b020e09
cal-training-plan = Plano de treino
# en: 5ef83b6b17b42f15d49c31f33e46ca8d4427e6ae
cal-twelve-weeks-to-half-marathon = Doze semanas até uma meia maratona em cronograma: base, desenvolvimento, pico, polimento, prova.
# en: fdab2603fde2488e117cca6335baee3c481231b9
cal-two-days-of-talks-and = Dois dias de palestras e oficinas por hora, uma cor para cada sala.
# en: c8bbdc31a9be182914dd6207c08837389224b33a
cal-two-issues-of-quarterly-from = Duas edições de uma revista trimestral do texto à venda, a reunião mensal e o lançamento.
# en: 0e4753002a6b042b841f5296f0cdb7c71110377b
cal-volunteer-schedule = Escala de voluntários
# en: f6003458ea2ce51dfa0efa7d0819ccb57ac35bd1
cal-who-does-which-shift-color = Quem faz qual turno, uma cor para cada pessoa, num banco de alimentos antes do Natal.

## the Diagram Maker

# en: 8737093597f4fbcf30fb6cb5d44b96f338f143c1
diagram-diagram = diagrama
# One app, eight kinds (mind map, org chart…); a 'thing' is whatever the kind is made of: an idea, a person, a step.
# en: a6c5e06888a8fcbcb520ea2a9952009715b62e25
diagram-mind-maps-org-charts-family = Mapas mentais, organogramas, árvores genealógicas, raias, linhas do tempo, Venns, mapas de assentos e redes, desenhados a partir de poucas linhas.
# en: 5c943d9da9c2dfa4508b7318865477cb55850904
diagram-empty-diagram = Um diagrama vazio
# The kinds, one of each kind's things (Insert's item), and how a line of each is written
# en: fcb9bd322ef2e2b0e304d49bdafd2842995a47e6
diagram-mind-map = Mapa mental
# en: 2cd7504a5a56c5729f37aca4d0234b698e0c0afe
diagram-org-chart = Organograma
# en: f78fddbccd57da0c8456fd39da6c21cdc0371020
diagram-family-tree = Árvore genealógica
# en: 5a79fb6ed9e87efcbde2485d08845fe16296c303
diagram-swimlanes = Raias
# en: 018514a3d58aa08353dd5e387ee29de45981c409
diagram-timeline = Linha do tempo
# same
# en: e5c282f3e15ca1cf6a0b7837f7c7cd8b2bc12783
diagram-venn = Venn
# en: 840cfb1a1746bbb150371dbcf3ed341983a80c11
diagram-seating-chart = Mapa de assentos
# en: 53ebc572b4a44802ba114729f07bdaaf5409a9d7
diagram-network = Rede
# en: bd69a4732fe12702d5ff5838852eb29e4a9e2e02
diagram-idea = Ideia
# en: 8c41ae88467fe5bbad09fcd488662b25c3ec5333
diagram-person = Pessoa
# en: dc416e1088e4bf094dfc9abe0210e0288f5a169e
diagram-step = Etapa
# en: e818d1b014a89db82a11b241637378ca44c757d0
diagram-lane-n = Raia { $n }
# en: 449bae38d10ded667eaa2d5371ebdf208f62c0ab
diagram-top-table = Mesa principal
# en: 688dc78a2b1bd6b72aaff78e4634642596ed3aab
diagram-table-n = Mesa { $n }
# en: 448ab73ba1c21e671e218fb91f2644c834f0c16f
diagram-set = Conjunto
# same
# en: ecdda59aea5ee67d7d854c969ccf7f4f4b4a4c54
diagram-thing = Item
# The picture, and the line editor over a thing
# en: c2e45b49b02d2ac7e1baf25d9d0a2f5c257281ad
diagram-tap-empty-space-for-thing = Toque num espaço vazio para adicionar um item. Para ligar dois, toque em Ligar e nos dois, ou arraste um sobre o outro.
# en: d4b16450c157188d2cf2e3968faee3709ebeca28
diagram-tap-here-to-add-first = Toque aqui para adicionar o primeiro: { $thing }.
# en: 37373f1290537ea3cee3be3f99534ec4acfd391f
diagram-tap-in-lane-to-add = Toque numa raia para adicionar uma etapa. Toque numa etapa para editá-la, ou arraste-a para outra raia ou posição.
# en: 639d02ad26e5be80f5baf69835b953dfc015178b
diagram-tap-thing-to-join-name = Toque no item ao qual ligar { $name }. Toque num espaço vazio para cancelar.
# en: 5d36f27a0649ac9ae67fb2e66f5be89ebc4719c8
diagram-tap-first-thing-to-join = Toque no primeiro item, depois no outro. Toque num espaço vazio para cancelar.
# en: 8953058d46b225514231aca0b8643f4e72547676
diagram-this-thing = Este item
# en: 53ea183a6bb5ad2942edd6884230b8f425c0eea6
diagram-add-under-it = Adicionar abaixo
# en: e9e7205b6f0bd7d9c8f1a1dfe85ef9d54979662f
diagram-add-one-more = Adicionar outro
# en: be34070c33b5c14155fe70a18891828387dd399d
diagram-add-after-it = Adicionar depois
# en: 5df0e8be499c468b0dab69bb2c4ca50b7721b5e6
diagram-add-branch = Adicionar um ramo
# en: ea5c1a20b7cfcfec8a35fb4c6a419a1314233755
diagram-shape = Forma
# en: f0b053e1c812d5a809f3ff9c206287cc97c84877
diagram-shape-usual = A forma de sempre
# en: 90d24ab49426f19e75a2b6c3fd9196603c2e0852
diagram-add-step = Adicionar etapa
# en: e0d73143de80d17e82de2e017ac156ca3b9c4e01
diagram-join = Ligar
# en: e45795fb6033ae4ecc1e2e3610273fce71a317d7
diagram-make-it-plain-line = Linha simples
# en: 3a4758c3cc8dac2d76026d0733816741f9b21d43
diagram-make-it-arrow = Seta
# en: a07496767ed7e5caf20bb803434a1aa088aaa97b
diagram-what-connection-says = Rótulo da conexão
# en: 7d531617dd394cef59d3cf58fc32b3bc458f6744
diagram-who = Quem
# en: b48a4ad455ccc1431a4d3304864d95fb5de61df2
diagram-connection = uma conexão
# en: ad87109bfff0765f4dd8cf4943b04d16a4070fea
diagram-empty = vazio
# The templates
# en: 8b0bc4ee7e0e6e592c5e8812fef8883b9cbc66de
diagram-empty-kind-to-start-from = Para começar, um diagrama vazio: { $kind }.
# en: cc9cfe196eaec8bbe041a0f648039cf31df71bc7
diagram-browser-api-database-cache-and = Um navegador, uma API, um banco de dados, um cache e um worker, e como conversam.
# en: 87796704431b42da8083f869f5ed707dae8cf8fe
diagram-building-project = Uma obra
# en: 5accd00ffa799aafee66a6e2e7a77c3e89abdd38
diagram-launch-and-everything-that-branches = Um lançamento e tudo o que se ramifica dele: produto, marketing, suporte.
# en: 9261260de34a3ec89f2846b1c6a53b8adc25bb35
diagram-package-through-store-warehouse-and = Uma encomenda por uma loja, um armazém e uma transportadora, com uma decisão.
# en: 0ef1081dd660cc404f38216048590ca0999c05d2
diagram-small-company = Uma pequena empresa
# en: 6dea73ecffb81e3db543a664a3ba6e602d58683b
diagram-wedding-dinner = Um jantar de casamento
# en: 1086ae322f0484af87b4a35b9537b35ad53ec68b
diagram-year-of-dates-from-plans = Um ano de datas, da aprovação dos planos à abertura das portas.
# en: c75834baf2bd8482dbb5a822f4466908244e65fa
diagram-cats-and-dogs = Gatos e cachorros
# en: 9e4600a93df1d0ffd290278244beed2111ac5cff
diagram-computing-briefly = Computação, em resumo
# en: 4944a571da52f0920a54f002e637dfc6e179603f
diagram-fast-cheap-good = Rápido, barato, bom
# en: 77373004b00a68bf2cad476daa1ef0af2a7e26f0
diagram-four-tables-and-who-sits = Quatro mesas e quem se senta em cada uma.
# en: 1db47899ccb6eda1f1c46cee3c73acb1394c00ca
diagram-from-lovelace-to-now-spaced = De Lovelace até hoje, com o espaço proporcional aos anos e as eras ao longo da base.
# en: c973a2e43350a1c09697af1bd39a17f3cfba2c36
diagram-from-order-to-doorstep = Do pedido à porta
# en: 91519d37fd9fe6f0c40b0429e0ed9f8eb8206006
diagram-from-job-description-to-yes = Da descrição da vaga até o sim, raia por raia.
# en: bfd1a142e965498fd2dbaa45ca87c1cbdc9071c9
diagram-grandparents-their-children-and-grandchildren = Avós, seus filhos e netos, com os anos.
# en: 347a51bd3c26ccac83baeca51966f318d5bb06c4
diagram-hiring-someone = Contratar alguém
# en: f30d75896062b87258051feec53d9f7c05059037
diagram-how-app-hangs-together = Como um app funciona por dentro
# en: 70a97689961708e74a02157e6675bbcab893b7a4
diagram-seven-people-who-reports-to = Sete pessoas, quem responde a quem, e uma linha pontilhada.
# en: 45ccf051d72194e5207999d9eeabaf9311e07ec2
diagram-garden-this-year = O jardim deste ano
# en: 3fa0b6c790e0b44a046fe73aa9cf77f99106074d
diagram-three-generations = Três gerações
# en: 206f4033c4733b2b04a85ee0de9d35b1a5acc692
diagram-three-sets-and-every-overlap = Três conjuntos e cada sobreposição, com o que fica em cada parte.
# en: 762ecdafab9b2868da1121459828ec245b03ac5e
diagram-two-sets-and-what-they = Dois conjuntos e o que têm em comum.
# en: f02e532d172e25cb200306e2edda8e4331418dcd
diagram-what-to-grow-and-jobs = O que plantar e as tarefas a fazer, como mapa mental.
# en: a6847567865dbe1e5266bbcd7f1f4e0049ee9eb1
diagram-biology-final-in-december-topic = Uma prova final de biologia em dezembro, tópico por tópico, e como o estudo será feito.
# en: e32c422ee266430ea9dd0cd2cc78750a1342302a
diagram-classroom = Uma sala de aula
# en: e491ee6c30111d9c51d83d4a19aba47a3c39c769
diagram-family-with-godmother = Uma família com uma madrinha
# en: c164cf0f878062c2b43b69bf4c1de2c3d6a1f94d
diagram-principal-her-assistant-principals-classroom = Uma diretora, suas vice-diretoras, os professores das turmas e o zelador.
# en: f25d2f240d3a52d5361d9b6dd4d8561290566159
diagram-move-to-lisbon-by-march = Uma mudança para Lisboa até março: papéis, um apartamento, trabalho e vida, e o que precisa vir primeiro.
# en: d2586903dd907f55b8076edbe00b87f4e45ab92f
diagram-elementary-school = Uma escola de ensino fundamental
# en: 3eff234615aa3d538d44f11142e266d62b44ef43
diagram-restaurant-kitchen = Uma cozinha de restaurante
# en: 3fecd5a70de57bb7748a775d7d4c6072bace1e50
diagram-router-and-everything-on-it = Um roteador e tudo o que está conectado a ele: notebook, celular, impressora, televisão e campainha.
# en: 949c596fb3177561b6f2515cbc92b6b68a4292c2
diagram-team-by-its-skills-design = Uma equipe por suas habilidades: design, redação e código, e quem faz mais de uma.
# en: eeb20483d989d9deef42a5ae150f171af0bc6201
diagram-expense-report = Um pedido de reembolso
# same
# en: ded9774849cab88a3dd08936595ffe270dd397a2
diagram-apollo-11 = Apollo 11
# en: b5723994f111884ca2f9a82ecb525fb6992e44c8
diagram-board-game-night = Noite de jogos de tabuleiro
# en: d69e423520fc900afc06f3d31ab286694fb7d67b
diagram-class-4b-at-four-tables = A turma 4B em quatro mesas por cor, e o cantinho da leitura.
# en: d8d0862686b742040e32f8f3235084ad61fcef28
diagram-eight-days-in-july-1969 = Oito dias de julho de 1969, dia a dia, do lançamento ao pouso no mar.
# en: ce31ba59543ea424a6019bc67976ace141d62d09
diagram-four-games-table-each-and = Quatro jogos, uma mesa para cada, e quem joga o quê.
# en: 9d35a9836a6bb4c6180f6c2880c8c19c22ed4ea0
diagram-from-photo-of-receipt-to = Da foto do recibo ao holerite, passando por um gerente e pelo financeiro.
# en: 1f1489585228c4bf2d9599bdff9fef70f59b4a60
diagram-moving-abroad = Mudar para o exterior
# en: a04755781fd967ec44d2f47f1ebf6ff83b2fe909
diagram-patrick-and-maria-their-six = Patrick e Maria, seus seis filhos com os anos que viveram, e a tia que os criou.
# en: 56aa5ec3b6a5e62a57ce1e1223c5f1f8148a7e02
diagram-studying-for-exam = Estudar para uma prova
# en: d7cda8e6bd3d07fe1968c61d6b068203911ae45c
diagram-sea-clouds-mountains-rivers-groundwater = Mar, nuvens, montanhas, rios, lençol freático e plantas, e como a água circula entre eles.
# en: a1da7a04adf4a0189219b39bddb2518c44ba382f
diagram-brontes = As Brontë
# en: 0c2311a818005e4508a11aa6a888f61a45bd9a3b
diagram-brigade-under-head-chef-front = A brigada sob o chef, o salão ao lado.
# en: 0c62114de8628cfe00011bba9cc35f003279ac83
diagram-house-network = A rede da casa
# en: 1fcf7cc436a073faa316df56cf1a4d3ec2b87d6e
diagram-water-cycle = O ciclo da água
# en: cdb628c70ae8584f4098828ec8a65f19d44697b8
diagram-three-generations-of-morenos-and = Três gerações dos Moreno, e uma linha pontilhada até uma afilhada.
# en: 0e60bdf5cc3dbaa6c2018bd31c760c1e46e79ab1
diagram-who-can-do-what = Quem sabe fazer o quê
# en: b27a04f87f9d4657107a8dbd89d32eb1dedb41b7
diagram-tap-empty-space-for-branch = Toque num espaço vazio para adicionar um ramo. Toque numa ideia para editá-la, Enter para a próxima. Arraste uma sobre outra para aninhá-la. Ligar conecta duas de um lado a outro do mapa.
# en: fd23500d007e121f9530bb8b530f367ed9e00825
diagram-place-cards = Cartões de lugar
# en: dd9ef7db14a8bdb18f7a266d6e91711443e71a29
diagram-print-place-cards = Imprimir cartões de lugar
# en: 030e26916d4c1d1ca0c41b3b447dde54ed891dbd
diagram-print-place-cards-card-guest = Imprimir cartões de lugar: um cartão por convidado, oito por folha carta, para recortar
# en: face83ee3014bdc8f98203cc94e2e89222452e90
diagram-guest = Convidado
# en: 5734dbf560e03e0dea1a1bd85af5088238d5d0e4
diagram-new-idea = Nova ideia
# en: 32c6bde8aa4d539c3b773b1f4cf66e15aa427faa
diagram-tap-empty-space-for-person = Toque num espaço vazio para adicionar uma pessoa. Toque numa para editar, Shift+Enter para o cargo, Enter para a próxima. Arraste uma sobre outra para colocá-la abaixo.
# en: 5f7463cc9e2e8a2e25990127091710a286d9765a
diagram-tap-empty-space-for-event = Toque num espaço vazio para adicionar um evento. Digite a data, Shift+Enter, depois o que aconteceu. As datas ficam espaçadas em escala, e um intervalo aparece como uma faixa.
# en: b6395077670d276b6a207a6eadb6f5a17c1fa854
diagram-lanes-name = O nome da raia
# en: 769bb19e615b7f8e2809e5882e2d05a18f57a531
diagram-when = Quando
# en: b23ea75ecf303b9756682c84abecebc7a010f2b1
diagram-tap-person-to-type-on = Toque numa pessoa para editar. Adicione + e um nome para um parceiro, Shift+Enter para os anos, Enter para a próxima. Arraste uma sobre outra para colocá-la abaixo. Ligar traça uma linha pontilhada.
# en: 14e56ce6d5f3d8d56d2ce979bf2eb20aaa9dd93d
diagram-tap-empty-space-for-table = Toque num espaço vazio para adicionar uma mesa. Toque numa mesa ou numa pessoa para editar. Uma vírgula começa o próximo convidado. Arraste uma pessoa para outra mesa.
# en: 7049f105f3a76be9cb8c6d7b74eb3edf60d9a7da
diagram-tap-inside-circles-to-add = Toque dentro de um círculo para adicionar um item. Uma vírgula começa o próximo. Toque no nome de um conjunto para renomeá-lo. Arraste um item entre os círculos.

## the Trip Planner

# en: fdd91fbac0e5654a70026a229cc8a5d869157b24
trip-trip = viagem
# A stop is a place on the route; { $n } is its number, { $time } a drive such as "1 hr 38 min". 'Trip Planner' and 'Plan' are above.
# en: 46644fef83a4f92870b2bda5079d97dae8b05b1f
trip-route-on-map-stops-in = Uma rota num mapa: paradas em ordem, cada uma com uma nota, e a distância entre elas.
# en: 199cd6e4be673dbec0dfaaa645071e949f5480cc
trip-gpx-route = Rota GPX
# same
# en: 97eeda258d4d0c87a81a7741038e625eda23a2a6
trip-geojson = GeoJSON
# The bar and the map
# en: 63746c80a9900aa0b9df832d6fe50b7318a88aab
trip-a-place-by-name = Um lugar pelo nome…
# en: c86d6e7640906afe6a57236c004f0b1af53b6ee8
trip-stop-at-middle-of-map = Parada no centro do mapa
# en: a52fccf0e1e5beca9d5885f1638d5e9a6a2684f9
trip-measure-in = Medir em
# en: 2458f1444290ced8aefad04d5c947b17bf9a81fb
trip-hours-of-driving = Tempo de direção
# en: 5fa6c4032be31076212eb57f2fe6ba44d445d501
trip-miles = Milhas
# en: 87bafdbb82c61625882d74515ef2c7e566177ea5
trip-kilometers = Quilômetros
# en: 8e49f86b47ba8e4ac259af7b5428623e7332489c
trip-join-stops-in-order = Ligar as paradas em ordem
# en: 7bdcf970899e9519b75f2dc24d1909f670b283cb
trip-show-whole-route = Mostrar a rota inteira
# en: fa157c9ab413b3c415d7ada7457694a35c7869a1
trip-where-i-am = Onde estou
# en: ab478f3efc840eebab919dff1b9512286f70c10c
trip-map = Mapa
# en: 4fa4643900d7a129558f6c34b681a8d419a9ef9d
trip-map-tap-to-add-stop = Mapa: toque para adicionar uma parada
# en: a481372d94c5d404a0bd0a597cda747c83e952a4
trip-map-comes-from-openfreemap = Os blocos do mapa são carregados do OpenFreeMap enquanto o mapa está aberto.
# en: dd1ac7c6150bf40973c618ac841d01f2281dea20
trip-your-location-is-asked-for = Sua localização é usada só para centralizar o mapa e nunca é guardada.
# en: 6c4827a34debc3c12e8a905f5e8025f0d22802cb
trip-n-stops = { $n ->
        [one] { $n } parada
        [many] { $n } de paradas
       *[other] { $n } paradas
    }
# en: 44896c642dce2a144eb35fdb61cedb762cc44ca1
trip-stop-n = Parada { $n }
# A stop's number is its handle; the bar under stops chosen whole.
# en: 372c19ab2c53f7582cdbe3823523a8760d0f2807
trip-stop-n-tap-chooses-it = Parada { $n }: toque para selecionar, arraste para mover
# en: 56f844200d56e1fc382c81f28972a39aab61e019
trip-chosen-stops = Paradas selecionadas
# en: 0e648419ea806b0cc4db81617f95870a094f3639
trip-stops = Paradas
# en: a9d55cf1a8a7b85ab9e293fc1e40a440986b0725
trip-show-on-map = Mostrar no mapa
# en: bdea0edfea6bebf4baf952432856faf7b3f43890
trip-name-of-stop-n = Nome da parada { $n }
# en: 4dad38541848da253722328a5517dffdda35b4ab
trip-note-for-stop-n = Nota da parada { $n }
# en: 0a8abf5522e2f20b1f976982533aabd909645324
trip-about-time-by-car = cerca de { $time } de carro
# en: 7f85e32db6c77473c8b172d1ad1dab75462705a3
trip-tap-map-to-add-first = Toque no mapa para adicionar a primeira parada, ou insira um lugar pelo nome.
# en: 472fd6a8979384a06de401f16cafb9cfdd9a824c
trip-insert-place-by-name = Insira um lugar pelo nome.
# Finding a place by name
# en: b75a19207f834200f4801a2db37886567baf25bc
trip-place-by-name = Um lugar pelo nome
# en: 7d7388a1d59910888c95c66fed24ad82cb5edbf2
trip-find-place = Buscar um lugar
# en: 57d3470391ec96a8442196a4ff85cf39e4f65e98
trip-town-address-museum = Uma cidade, um endereço, um museu
# en: bce06414177f72ab70e6387b6af9f8ceef0d6049
trip-search = Buscar
# en: 1a6a5ba8c23ddb672874a2996abaee1fe933abcd
trip-searching = Buscando…
# en: 07a4d61733e108a8ffa6e5753e09227b6a1a0f80
trip-searching-sends-words-you-type = A busca envia só o que você digita para o Nominatim, do OpenStreetMap.
# en: 2b36ec5f26fb5c35fccb5edd05776349d238b677
trip-places-found = Lugares encontrados
# en: 6c70807e19d1f88aae7d66770719debbaf4ae89b
trip-nothing-found = Nada encontrado.
# The templates
# en: ce482808305f25f4c7f63905061b0c411444f12c
trip-week-in-portugal = Uma semana em Portugal
# en: 3a4002be5f16560bb462d3f37d8b2caac8a65603
trip-lisbon-to-porto-by-car = De Lisboa ao Porto de carro, em quilômetros, uma dica em cada parada.
# en: 72fa00e64f1816bfe62cd5e5ebae7ddd8bbc1d59
trip-down-pacific-coast = Pela costa do Pacífico
# en: 6d871c8c9ed845cfaaafff0c18e335ce6da9ba42
trip-san-francisco-to-los-angeles = De São Francisco a Los Angeles pela Highway 1, em milhas.
# en: 8396776ccda695ac7d6e5f12a1eaa4dd3edecfac
trip-scottish-highlands = As Terras Altas da Escócia
# en: 7a3f06a64060636652afe5912e0a00016bc3d17f
trip-loop-from-edinburgh-each-leg = Um circuito saindo de Edimburgo, cada trecho em tempo de direção.
# en: 9660e47a7aad398fbc88947cd22e8628b2a92115
trip-rome-places-to-see = Roma, os lugares para ver
# en: f01c658cc1c5b1dbfba8045b885174d2f5a3d154
trip-places-as-dots-not-route = Lugares como pontos, não uma rota: o que ver e quando ir.
# en: e50e4931f42687faef4a226f93981bb38a937ce9
trip-weekend-in-copenhagen = Um fim de semana em Copenhague
# en: 402e0be1180f76470536e904cec4f7242211bb15
trip-friday-night-to-sundays-train = Da noite de sexta ao trem de domingo, a pé, em quilômetros.
# en: a5594e90d42f49b6ce9e2842193b64f380d1a10c
trip-icelands-ring-road = A Ring Road da Islândia
# en: b237aa87bc63dccebef93e19a8ef785d96ba69ce
trip-ten-days-around-island-by = Dez dias em volta da ilha de carro, cada trecho em tempo de direção.
# en: 89059cee91b704cf1c0e42de4225df2968a207e7
trip-dublin-food-crawl = Um roteiro gastronômico em Dublin
# en: b934fa6dfc063b38e47ce12ed4622e1cc0d55b75
trip-seven-places-to-eat-in = Sete lugares para comer numa tarde, de oeste a leste, uma caminhada curta entre cada um.
# en: 2149c2c628bda1d9ea8522144f7ca59ce2a6bcc8
trip-yosemites-mist-trail-loop = O circuito da Mist Trail, em Yosemite
# en: 056b43a68d915001b02640fbb4ec910045a406ad
trip-two-waterfalls-on-day-hike = Duas cachoeiras numa trilha de um dia saindo de Happy Isles e voltando, em milhas.
# en: b1365d430388f423cf7142e4a78c7470fed8a5fc
trip-loire-by-bike = O Loire de bicicleta
# en: e0fc4a0bf8e42cf48f5f6825bc3b8420df625254
trip-orleans-to-saumur-in-six = De Orléans a Saumur em seis dias, de castelo em castelo, em quilômetros.
# en: e68d998a80765bfa302dd2b477f31c97db0d51d2
trip-college-tour = Um tour por universidades
# en: 02b9d4cf509b27e9011826d208a7831782bb08a6
trip-six-campuses-in-new-england = Seis campi na Nova Inglaterra em uma semana, uma visita marcada em cada um.
# en: 651b0f889a962febf3a80370511cbc08abac73da
trip-japan-by-rail = Japão de trem
# en: f687060ca9b759a7ed4bca61f7a2bf96764f2f8e
trip-tokyo-to-miyajima-in-cherry = De Tóquio a Miyajima na floração das cerejeiras, de trem-bala.
# en: afea6c128d27238aad4e11871dfff6f692334301
trip-last-100-km-of-camino = Os últimos 100 km do Caminho de Santiago
# en: 33d01f381424bbc8bbd1b6a9487b3a53c38d07e9
trip-sarria-to-santiago-on-foot = De Sarria a Santiago a pé, uma etapa por dia.
# en: b15aca8406aa957e0b92331f3c94b96775672e6b
trip-new-york-in-movies = Nova York nos filmes
# en: cdd506e6983757bd11c62cbbe6a0acbbd4002303
trip-seven-film-and-tv-locations = Sete locações de filmes e séries, da zona norte à zona sul, num dia.
# en: 2cf068b9c859d837fbc257f1dc20a64d0d96b2b0
trip-wedding-on-lake-como = Um casamento no Lago de Como
# en: a3dec1f6e3f5856eb26a70a9c329744d499a1afc
trip-for-guests-where-wedding-is = Para os convidados: onde é o casamento, onde dormir, como chegar.
# en: 0fbbb28a6e64acfee9300ecf05016dcf149a5a19
trip-presenting-trip = Apresentando a viagem
# en: 24848d1e92a4b831f8fdae547c2fbfdc0d1e441b
trip-presenting-next-stop = Próxima parada (apresentando)
# en: a802f6e93c981ee6dd02df366f0141ca3aa085e0
trip-presenting-stop-before = Parada anterior (apresentando)
# en: 3b14d20764a1fdef5ee74f4defab4ff20b0e7cce
trip-put-stops-on-calendar-day = Colocar as paradas num calendário, um dia para cada
# en: 16fa5ad4958332a6bbb1eae6d1a8c6ee6f2c7752
trip-first-last = Primeiro ou último
# en: 0aa341109cff3c75e204930fdeac94f52278bb67
trip-next-stop = Próxima parada
# en: 35bc0362a4899961a0e878990611c13021c1e549
trip-stop-before = Parada anterior

## shared: the Word Processor's looks, the header's Home, a money column's currency

# en: 958de540438a0fa530d47d2c072d0d9c22cd2af5
looks-typewriter = Máquina de escrever
# en: a5c78a86fab1c02cd981c23b8bad5dad3e7438e3
looks-serif = Com serifa
# en: 70f8bb9a8a5393ef080507a89e4b98d139000d65
common-home = Início
# en: e070de224434a2acd352b35cec46f34f9e08e1b2
looks-currency = Moeda

## the Calculator app

# en: a0015ec89d8034b2ca4a8f0219350514e19294a0
calc-calculation = cálculo
# The tape is the list of lines worked out, as on a printing calculator. 'Calculator' and 'Numbers' are above.
# en: ab4ea6f8fe06812a128297560bee7aff1be0c040
calc-calculator-that-shows-its-work = Uma calculadora que mostra as contas: nomes, unidades e conversões, e gráficos de y = f(x).
# en: f146f8e93fc9312f6b8003b048cd24d1574469af
calc-tape-text = Fita como texto
# The bar
# en: 9a7405ebcedde5be8d095a986ea8794e19ee84e2
calc-graph = Gráfico
# en: a3310f1f9bbb12cd753850392faec8453a10c709
calc-clear-tape = Limpar a fita
# en: 14a09e767bb648a339ba82fb609c02f3d9aa4228
calc-clear-graph = Limpar o gráfico
# Insert: functions, and what the second engine reads
# en: 2b961dea1dc0c60ddf9a2c8e9d090f6f7d082483
calc-functions = Funções
# en: ca0c5d6d0a40f5f2e6f47ee8fc8b934a3eece03f
calc-sine = Seno
# en: c1951ad44359d27f765c0f1c7bfea678577a3fb1
calc-cosine = Cosseno
# en: 7ef1446b5f4ac08a82f28ef66bf019af3ed9c3c5
calc-tangent = Tangente
# en: f90781f1beba7ea766ef6fddf4672221c99da01f
calc-natural-log = Log natural
# en: c4607860d3bb073b2fe96de25c2566b33f6e5610
calc-log-base-ten = Log base dez
# en: 47a3278f023594b94c900b5d792366be2e8b3d39
calc-square-root = Raiz quadrada
# en: 35e4a1a9ace5e53c1521b13130f3b1fce0bb312b
calc-absolute-value = Valor absoluto
# en: 8e4e872b30d442c4d7f1edf2cabdff971300b607
calc-factorial = Fatorial
# en: c584662e0778e58334ec2e9f7fc7f58a98d4dca8
calc-e-number = e, o número
# en: f3afae23c74a7d1a42a52c0c47bfeb1191b6b6e9
calc-x-for-graph = x, para um gráfico
# en: 1cfd7bfc7d3d79d7ea28a91bdc6e032559103831
calc-units-and-algebra = Unidades e álgebra
# en: de1e4faaa9758db564ba458c3956824881efcd9c
calc-convert-to = Converter para
# en: 95562b515314072f0bc7658aa71f2ef77371d893
calc-derivative = Derivada
# en: 965a00d9ba9665ad57ca3edefdcca07a61d3ca95
calc-simplify = Simplificar
# The tape, the line being typed, the keys; { $answer } is a result such as 42 or 7.62 cm
# en: c51c55b719457118a73f5732f4dd4772aaba2e20
calc-tape = Fita
# en: 1acb1c0448ace57b632dc2d56121f45a18e646be
calc-line-n = Linha { $n }
# en: 43885eadc7bc789d89e6e81db680818d2dd1b223
calc-put-answer-in-line = Inserir { $answer }
# en: a9c16dd084ce3781568419133b0fa0c0f57aa727
calc-no-answer = Sem resposta
# en: cf23123f857abeda1d28fc9b85cc7eba8d20f3b1
calc-take-away-line-n = Excluir a linha { $n }
# en: fc9ce14b28c6f2c3b72caf056ca604b2b96f7d2b
calc-sum = Soma
# en: fdb6ecce95257d64ccde93310bf9a9adc8ad249e
calc-type-or-tap = Digite ou toque
# same
# en: e1745e3e21e84b24c379af6f45a18e1a21e56577
calc-y = y =
# same
# en: 97e60be18b1afcca3cde2fc6df4343208cefb0a1
calc-y-equals-ellipsis = y = …
# en: 71f2d6a97665cb72b50a6384a06af3e014b96db5
calc-at-x-1-answer = em x = 1: { $answer }
# en: e5651c683f14c95aa972cfdbc300d9fecfe02019
calc-keys = Teclas
# en: 88d130a66de8e5db01660642d9f23e1f0eef97dd
calc-backspace = Apagar
# en: d1149c36a0edcfbeae98bf270da3f543b6c6a866
calc-clear-line = Limpar a linha
# en: 097a41c8c7e58b9b655d7b3e31a3673466595450
calc-answer-before = Resultado anterior
# en: 2ee9e26d39d7113bd8fea80639d6257ab1bdf8cc
calc-type-sum-or-3-inch = Digite um cálculo, ou 3 inch to cm, e pressione Enter. a = 12 salva um resultado com um nome.
# en: 0bef86b24e006bd994db1509b268156522c7dc2c
calc-type-curve-in-x-such = Digite uma curva em x, como x^2 ou sin(x), e pressione Enter para desenhá-la.
# The templates
# en: bcb584ffecef3a17141a771a3ceedbbe6d474ca1
calc-splitting-bill = Dividir a conta
# en: 0a45fc60c975ea141733f982179ead17af8767b6
calc-food-drinks-and-18-tip = Comida, bebidas e 18% de gorjeta, divididos por seis, cada passo guardado pelo nome.
# en: 2c9e678b58314997051ff2c13d56c92ea6bce7d7
calc-shopping-total = Um total de compras
# en: d8719443b912bfaadd4f5d8fb2f1fc095f58ff52
calc-tape-of-market-apples-and = Uma fita da feira: maçãs e queijo por peso, o total e o troco de $60.
# en: 56d12d641f4f4177e63e120c8bd10a8e7348357f
calc-tax-on-price = Imposto sobre um preço
# en: 8a7d0a08d1e03c2974f84aa039e7871c5b232245
calc-new-york-city-sales-tax = O imposto sobre vendas de Nova York somado a um preço, e retirado de um recibo.
# en: 80296be8eee3142eb634c0045f82e15b5e5373aa
calc-percentage-change = Variação percentual
# en: 93650e756cc879e41310d678219f483e5ce2cfd1
calc-rent-up-from-1-450 = O aluguel de $1.450 para $1.595: quanto subiu, quantos por cento, e comparado a um aumento de salário.
# en: 9ff9fc7e0344944578d50820e0326f7bf34f1c8e
calc-kitchen-conversions = Conversões de cozinha
# en: c7ccdb52f144fcec56adb8ecb5264f35d03600c0
calc-cups-ovens-spoons-and-weights = Xícaras, temperaturas de forno, colheres e pesos, de uma medida para outra.
# en: 267b3d4696b05cc65039fcf4afb8cd9548ed5a29
calc-scaling-recipe = Ajustar uma receita
# en: a0e9dcbc29ed1364a4891c3671dd43675af64d11
calc-banana-bread-for-eight-made = Pão de banana para oito feito para doze: cada quantidade vezes um e meio.
# en: 8639704eb84800c829b41e6fcd833d686dcb41f6
calc-unit-conversions = Conversões de unidades
# en: 2aef2060ccb74d32576f5b1f936372bdd97252f3
calc-feet-to-centimeters-miles-to = Pés para centímetros, milhas para quilômetros, libras para quilogramas, Fahrenheit para Celsius.
# en: 7b31203b4780df1cd410c84049ed4d031dacc8e3
calc-currency-at-rate-you-type = Moeda a uma cotação que você digita
# en: 5f4e47693383fd619db1b39871b821a7fccf86df
calc-trip-priced-in-euros-and = Uma viagem orçada em euros e convertida em dólares, com a taxa do cartão somada.
# en: 6645ae7e46c209b7ba6f5fb3b6aa707395a2c3d2
calc-fuel-for-trip = Combustível para uma viagem
# en: e2d3235c5cfd9ceffb4e54f0635e4f3841b0c0e1
calc-boston-to-montreal-and-back = Boston a Montreal e volta: milhas, milhas por galão, o preço, dividido por quatro.
# en: bb294d581aa3512dfdaf06cb5705338f026425ff
calc-paint-for-room = Tinta para um cômodo
# en: 8899142eaeb03e3a2cfc17f5e68f1977478e2ce5
calc-walls-less-door-and-windows = Paredes menos a porta e as janelas, duas demãos, em latas de um galão.
# en: fa9aac4028931969e4e43d5926f21c1c02b03737
calc-time-zones = Fusos horários
# en: daa6b831387e404e18a932466e1b26486e942c1b
calc-one-call-at-9-in = Uma reunião às 9 em Nova York, e a hora em Londres, Berlim, Mumbai, Tóquio e Sydney.
# en: 4126383a0888802d508caf9f1e9a973554c6eb7e
calc-running-pace = Ritmo de corrida
# en: 73e59d9404aa7a32f2e7e9ae9ff609c2a74d14cb
calc-10k-in-52-30-minutes = 10 km em 52:30: minutos por quilômetro e por milha, e a meia e a maratona completa nesse ritmo.
# en: d1411ae3cdd27fda5ea57577c408be223f586cf0
calc-body-mass-index = Índice de massa corporal
# en: cf37a053ab6daf8527ff908a4479b6fb38654155
calc-weight-over-height-squared-in = Peso dividido pela altura ao quadrado, em quilogramas e metros ou em libras e polegadas.
# en: 18c8c5aa1c31cb796ef6aa8086b794bc59e4d454
calc-dose-by-weight = Dose por peso
# en: a2cdd7739e2ff2b4f1ee78074c5c7981d1b877f9
calc-milligrams-kilogram-turned-into-milliliters = Miligramas por quilograma, convertidos em mililitros de um xarope; confira toda dose com um farmacêutico.
# en: 4699da98e2d343e04aa2465082aedd4d5053aa11
calc-electricity-for-appliance = Eletricidade de um aparelho
# en: d1b1126c73c13b523ce30bd2f563ad1a7b1c0210
calc-watts-hours-day-and-price = Watts, horas por dia e o preço do quilowatt-hora: quanto um aquecedor custa por mês.
# en: 96aeea666f6bd696d83ef3dee80fff1fcc3ff896
calc-loan-payment = Parcela de empréstimo
# en: 9c2f158098b8fc30f79ae0d1db9391a68d8aea9a
calc-24-000-at-6-9 = $24.000 a 6,9% em sessenta meses: a parcela mensal e os juros no total.
# en: 3c48bd272b7ad823e277ca649218ae107832bca4
calc-compound-interest = Juros compostos
# en: ce79ef1a5e051c360028ef440ccc8258554abe0a
calc-5-000-and-200-month = $5.000 e $200 por mês a 5% por dez anos, comparados ao que foi investido.
# en: 813161b07c2ed5cab82b09f8c31b3810800bcd26
calc-break-even = Ponto de equilíbrio
# en: bee9b48a097d165fe0d11f7c3a7175019c158c5e
calc-costs-against-sales-for-coffee = Custos x vendas de um carrinho de café: onde as linhas se cruzam está o número de copos por dia de que ele precisa.
# en: a9047269b4f64dbbb2df8503315406b2b33fc4e9
calc-curve-and-its-slope = Uma curva e sua inclinação
# en: b5f43817a99082555a1fc4891fd2eb5bfaba6e10
calc-x3-3x-its-derivative-and = x³ − 3x, sua derivada e a tangente horizontal no ponto de mínimo.
# en: d4802215f2c0025bd9e3f3fe025230ceda4e830b
calc-waves-adding-up = Ondas se somando
# en: 9e46b2d75638fb2ebe905ad0c4be8059be6487cc
calc-sine-waves-summed-on-their = Ondas senoidais somadas, a caminho de uma onda quadrada.
# The grip on a line of the tape; the bar under lines chosen whole.
# en: fd71cff4626f555a0e69c5b6801a591cabd1d173
calc-choose-line-n-drag-it = Selecione a linha { $n }, arraste para mover
# en: dab2e3d9cf8c3bfccd20fa34fac6fc738ce9aba7
calc-chosen-lines = Linhas selecionadas

## two links compared (kit/ui/compare.ts)

# en: 8aa57de6dce6ee1c35c6aba7426503281876b258
compare-changes = Mudanças
# en: 8d105cf44d3926289e65c1c83d8e37cb23fd049e
compare-compare = Comparar
# en: 24512a18bc6d2c27213ad28b26ce9271d94175af
compare-no-difference = Sem diferença
# en: 8f0fb2d2ece91d9de4ed64f23a12b475c3e18970
compare-not-link-to-tiny-little = Não é um link de documento do Escritório Pequenininho
# en: e82be1221a13b593fd3fd58ffe24f3c3ba58f783
compare-paste-second-link-to-see = Cole um segundo link para ver o que mudou.
# en: 442aef6fc360061295985657c4489b3c4d360cc3
compare-paste-link-to-document-as = Cole o link do documento como está agora
# en: 7fb07fcb91ba19442009f16f24be4ef85b3eca16
compare-paste-link-to-document-as-it-was = Cole o link do documento como estava
# en: 0ae84aa126111ee639f685e9ed05c6895e632a90
compare-put-in = Adicionado:
# en: 210dd62a81e43d19e22018878ba665485e0526cb
compare-swap = Trocar
# en: c331654dfaed937af3dc0e72f31b21fdfb1aa325
compare-taken-out = Removido:
# en: aec0a618ef67ca171ab77615fc7cab57405fea3f
compare-first-link = O primeiro link
# en: 123bc4a6d63cd1415119c84ed21412a29ef9fbcc
compare-second-link = O segundo link
# en: 010030de6a30e85dd769e07201d8373ebff655c8
compare-two-links-to-documents-side = Dois links de documentos, lado a lado: o que o segundo mudou fica marcado. Nada sai desta página.
# en: 2053662dff5d94e9ea30321321ce6cd0df8f0027
compare-different-apps = apps diferentes
# en: f4e4b3a1d739ce43635eb9d75d97403c420c0642
compare-n-blocks-taken-out = { $n ->
        [one] { $n } bloco removido
        [many] { $n } de blocos removidos
       *[other] { $n } blocos removidos
    }
# en: 0041ce2f8795b8fbc93244ba17b668d115906ef3
compare-n-put-in = { $n ->
        [one] { $n } adicionado
        [many] { $n } de adicionados
       *[other] { $n } adicionados
    }

## files and zips dropped on the page (kit/file/open.ts)

# en: c99db7abba3f7227854d93a163ad3494de4e1571
open-opened-name = Aberto: { $name }
# en: f917dee4211bd4af58db8efec79e354e1ffb4912
open-that-file-is-not-words = O Escritório Pequenininho não consegue ler esse arquivo.
# en: 1d08903947cc83b648f8ad96b1e23466a2dbed11
open-that-file-is-too-large = Esse arquivo é grande demais.
# en: 8f432852569edbf7610713a6554e7a61396327d5
open-keep-them-on-this-device = Salvar neste dispositivo
# en: c4fe6d8b035f6108e8a7e0037667dacf3d6cca25
open-nothing-is-saved-on-this = Nada está salvo neste dispositivo. Salve-os aqui ou abra um.
# en: 0826daee1d616f7de3a2b205eb2360fcaccc77ef
open-first = Abrir o primeiro
# en: 59d36bf6c42ab3ae1481fe62abbc67ffef7a8b22
open-saving-in-this-browser-n = Salvando neste navegador: { $n ->
        [one] { $n } documento guardado
        [many] { $n } de documentos guardados
       *[other] { $n } documentos guardados
    }
# en: 4fc6621d5b53d413dd1fd42cf7e7834ee3ecba5a
open-that-zip-holds-no-documents = Nenhum documento legível encontrado nesse zip.
# en: ed5d2e1ab481efa92392820d83922b25c236c730
open-n-documents-kept = { $n ->
        [one] { $n } documento guardado
        [many] { $n } de documentos guardados
       *[other] { $n } documentos guardados
    }

## a document's QR code (kit/draw/qr-picture.ts)

# Restored around the document: search, Find in this document, the shortcuts and the apps' keys, Mod+S, the size of
# everything, Add to home screen, another version kept here, where the link fits, Open in another app, the QR code
# of this document, Insert narrowed by typing, Trip presenting, a seating chart's place cards
# en: 775db36d459744f2dc73dcb147ab032f4b6f4a09
qr-code-of-this-document = Um código QR deste documento

## the keys, the shortcuts and the size of everything (kit/core/keys.ts, kit/ui/zoom.ts)

# en: e5737972ceac5c184d5009e9ee1746c4b3292f26
keys-normal-size = Redefinir zoom
# en: 4fc05f2763ba31e2d3be5f08e7d0bab5d5dcbf78
keys-everything-larger = Ampliar
# en: a4ae4b24a1f5369c2bff61abdbc221170e4b27d8
keys-everything-smaller = Reduzir
# en: 67312061f24800b7dc75b07101329959c5c1af88
keys-keep-this-document-on-device = Salvar neste dispositivo
# en: 4d5e11a737e63d755f4127a0139f235f3794b6c6
keys-show-these-shortcuts = Mostrar estes atalhos
# en: da05037a43419e15395f52f0ed4dcb0c7f75c1f2
keys-this-page = Esta página

## Find in this document (kit/ui/find.ts)

# en: 475c848673a3f79fa778f01c2bd5a721d4c41707
find-not-found = Não encontrado

## a menu narrowed by typing (kit/ui/menu.ts)

# en: a9c25fead588babdd6b90b343a47f716f722312e
menu-nothing-starts-q = Nenhum resultado para “{ $q }”
# en: ddf17f8747a6b36489443d6b09c25b429a1ea675
menu-starting-q = Resultados para “{ $q }”


## who did what, listed for review beside a document several people write (kit/ui/review-panel.ts)

# en: 8aa57de6dce6ee1c35c6aba7426503281876b258
review-changes = Alterações
# en: e6e3bb8760dfc9ea888b1967a09130f9c89fce15
review-none = Nenhuma alteração para revisar.
# en: 42e31dd677dc8b702293354c898041b64c77c442
review-put-in-for = “{ $took }” substituído por “{ $put }”
# en: f328a19b27f5338a00f443da396faccd6d9030a1
review-put-in = “{ $words }” adicionado
# en: a67a3c5917ce7d2467dc22ea5d88e34d7c253b5b
review-took-out = “{ $words }” excluído
# en: 0a327a9ace030c351cd61b21a1eff225ff12941c
review-put-back = “{ $words }” restaurado
# en: 309250888492d1a0aaebb8f6920e9776a0c0dcaa
review-restyled = “{ $words }” formatado
# en: be485cefbc9f51f3315136dd5bb07ea3fa8d04c0
review-put-in-line = Linha adicionada
# en: 1f1fe15e0ff5fad870fa70dfa7d7c39cb13b807c
review-took-out-line = Linha excluída
# en: 7f356b013fff2debeaa8414c985236bd05276b21
review-changed = Documento alterado
# en: 92da3da547e5dd5677b18922b1611f08c61f4681
review-rejected-putting-back = Alteração rejeitada, restaurando “{ $words }”
# en: b10117b3632f96b6169864b190e3c106a212dc2a
review-rejected-taking-out = Alteração rejeitada, removendo “{ $words }”
# en: 30983f282a9a57909b378cd4134d143a067e0415
review-rejected-restyling = Alteração de formatação rejeitada
# en: e235e19c7ec71b01d43fe842983f3a80c6212095
review-waiting = Aguardando você
# en: 6b94b0a9cbfbb2fc3ce5081c50246ab3016e4c73
review-yours = Suas, aguardando os outros
# en: a90ec4fbb1f4f2050856da437722dada4ab986dc
review-reviewed = Você revisou
# en: 61a0572c4893ef34311320d84c82df88bea83e11
review-accepted = Aceita
# en: 27eeb7a291bfc566447d9cd928e98caf90f70ee6
review-rejected = Rejeitada
# en: 664b4269aeb67f403d95cde6c1d30eb3f135b08f
review-accepted-by = Aceita por { $names }
# en: 9e374afbcb1f0734401d4464d24993a8a3245d54
review-rejected-by = Rejeitada por { $names }
# en: 41b8f5693f30107a055b7507a7095b5ca0aa8fd9
review-n-waiting = { $n ->
        [one] { $n } pendente
        [many] { $n } de pendentes
       *[other] { $n } pendentes
    }
# en: bb54db510a92908a5a4df79fc1ad1eae8df50ec3
review-accept = Aceitar
# en: 2b03b59293b6fc7101306f5d9ae1e96327bb419a
review-reject = Rejeitar
# en: 821d1f7909a5146fa98fd5228675c49e64c6e60b
review-accept-all = Aceitar tudo
# en: 35c291a4ab2f675bdb9437918790287fcfec88fa
review-reject-all = Rejeitar tudo
# en: 76cc08ef327763a9a7b47697d90d71a69acbed05
review-accept-all-by = Aceitar todas as alterações de { $name }
# en: 56db173f938aff6b5e405bb416ba178d4d344159
review-reject-all-by = Rejeitar todas as alterações de { $name }

## comments beside a document's words (kit/ui/comments.ts, kit/ui/comment-box.ts)

# en: fce06e20e5f7f74aacccab40b59b75a56c8f7305
comments-comments = Comentários
# en: af65ae0e9f04990618e53d608489530582356c11
comments-new = Novo comentário
# en: 207b24fc9b9276a4b2709de85e55eb8adbba3806
comments-none = Nenhum comentário ainda.
# en: 4a88284dee66496310481a76d3d91ba0a1099aea
comments-select-words = Selecione palavras e escolha Comentar para dizer algo sobre elas.
# en: 570aad8456c6d9321e051c22879ae5833cf0cfde
comments-words-changed = Em palavras já alteradas
# en: 64d379f0d0c939707ccfbb7245f744611def8c96
comments-whole-document = No documento inteiro
# en: d999aeb0545fa93c44c82d1abb928c06e3590523
comments-resolved = Resolvido
# en: ac7f958cc028becfb4b2bec9c474bd2d5e8b6095
comments-resolve = Resolver
# en: 61e05da2a47259dbae5eb58fad4b1af04dd69e07
comments-reopen = Reabrir
# en: 6c2bb735a46a8ff307fe2e638d581295b2a49e09
comments-reply = Responder
# en: 3a71e78cdb4d792bb688c8dbba093a0bda884647
comments-n-replies = { $n ->
        [one] { $n } resposta
        [many] { $n } de respostas
       *[other] { $n } respostas
    }
# en: 911d801f12b06712dee871fc5f647eacc04e430f
comments-by = Comentários de { $name }
# en: 23b48bef02ad4d2437d3f19ab9df708fac256c00
comments-ask = Perguntar a { $name }
# en: 9dd346ebb60f70ca00c786e8697e934709bf0a73
comments-asks = Pergunta a { $name }
# en: 13ff50a2189f50a0c931f16e02b060b37ec0208e
comments-answering = { $name } está respondendo…
# en: b37554f695b15005fd23907b9488e0a8ad4bca5f
comments-people = Pessoas
# en: 0f87ce5a3cbdf6796c6f152204e44b143201290f
comments-write = { $what }… @ para pessoas

## a host's own pages: its table, its search, its header (kit/ui/table.ts, kit/ui/search-box.ts, kit/ui/header.ts)

# en: 4816c01fcfc82e618ba8d4f9f2d5cca84f36a4c1
table-filter-rows = Filtrar linhas
# en: f648af13b3a158a514634b7a27501c621e4f9c87
table-add-row = Adicionar linha
# en: 45b553017087942f58e36f1963f58398aaa93cef
table-select-all-rows = Selecionar todas as linhas
# en: 9320afbefdcf309b4b763224769937b3936d517a
table-select-name = Selecionar { $name }
# en: e892255d168b0ccc00b895b653a7ff8d9a7ab4f0
table-no-rows = Nada aqui ainda
# en: 7dc03a2b77e86b5ce3279f1239cf7eed2c3e31dd
table-no-rows-match = Nenhuma linha corresponde
# en: fc6c0582fa83a05374d53d05a9e4fbd9a76f7adc
table-sort-hint = Ordenar por esta coluna. Shift+clique para ordenar também por ela.
# en: c3cd636a585b20c40ac2df5ffb403e83cb2eef51
table-row-actions = Ações
# en: 0a35ecd2f44a46e9904bd46d91557748cc409ac8
table-actions-for-name = Ações de { $name }
# en: ab5297fdaa47a693168d73de9b199b904eddba8d
table-no-records = Digite para buscar
# en: bce06414177f72ab70e6387b6af9f8ceef0d6049
search-label = Buscar
# en: 1a6a5ba8c23ddb672874a2996abaee1fe933abcd
search-searching = Buscando…
# en: 938206ae8c35210570eff0f625f7174736ab50d3
search-failed = A busca não funcionou. Tente de novo.
# en: 445b04c118dbe3becf81b1490e4f09218cd85a09
search-n-found = { $n ->
        [one] { $n } resultado
        [many] { $n } de resultados
       *[other] { $n } resultados
    }
# en: 1c8d7da8241f46e35847a6ee94585aa15c895038
search-nothing-found = Nenhum resultado para “{ $q }”
# en: 0ecef6f95577e3e82d8917d2d3e89d1aa83afd09
header-breadcrumbs = Trilha de navegação
# en: 4cebf6eb94e9c19167d02308623d15bc597b63cd
template-picker-all-apps = Voltar aos apps
# en: 3dfae1ccc665881b5464634d32ae1c7a301ac757
field-edit-name = Editar { $name }

## the Board

# en: e879b0be0190766af9d315adbc46dcd7314f0b3f
board-board = Quadro
# en: 9ea5e97d2f481d5427902c67e55a54ec377e4761
board-board-lowercase = quadro
# en: d1b387380c728b48ad48dad8e820910a5b9823d8
board-cards-in-lanes-by-status = Cartões em colunas conforme a situação, cada cartão uma linha de uma tabela.
# en: bae7d5be70820ed56467bd9a63744e23b47bd711
board-status = Situação
# en: 8665aed3624f4916345a2b028d6d28d352ad4245
board-to-do = A fazer
# en: 9f1ffa416cd0e63113fa0244f18e15e1a1079c18
board-doing = Fazendo
# en: e9b450d14bc2363d292c84f17cfad5cfbd58a458
board-done = Feito
# en: cf5fbf174610c73177abf9c8651380a7704db1bd
board-no-cards = Nenhum cartão
# en: 0463e9010e415ef45e74451772c13dbd858b5db4
board-n-cards = { $n ->
        [one] um cartão
        [many] { $n } de cartões
       *[other] { $n } cartões
    }
# en: ec6f345f456be5e906efb61c1bd7cc91fbe8c3d6
board-open-cards-in-spreadsheet = Abrir os cartões numa planilha
# en: 4d4ce73b15660f20977ad7efab2283c51bdae008
board-card = Cartão
# en: 8ccf7349a24f44599bb594439759d55772afee20
board-lane = Coluna
# en: 5e8cce6827d0497950b63c967f9543df9fa8b1a4
board-add-card = Adicionar um cartão
# en: 9b16c4bcc3877580d2535eb47b42650501308935
board-delete-lane = Excluir coluna
# en: c0a3ef619ab093df30dca80bc872eedfe5850b52
board-move-to = Mover para…
# en: 7b4bff0cec6d8f2a2abd46cfaa219d8214122ca1
board-rename-lane = Renomear coluna
# en: 79b66240efe711f91cce563f1d617c7c4e6f5455
board-narrow-lane = Estreitar coluna
# en: 4b56664ff2a4f5e3664a8a72c81014417656228d
board-widen-lane = Alargar coluna
# en: 989daa44bce2c13fd826839f682b673c2ba00556
board-collapse-lane = Recolher coluna
# en: 44ffae7e426c6c6cb6e36b7913029f4bd286eff5
board-expand-lane = Expandir coluna
# en: cf6dc32236a1e2d47ecd9b400ed36569290b3a78
board-lane-color = Cor da coluna…
# en: 1d5c5b44886211206754a909bcf3b856de371f32
board-no-color = Sem cor
# en: 27a01d4772038a3f83552908e0470604e773f8af
board-amber = Âmbar
# en: ddcd2f2e783a0ee9fa8d93732423a0504c651596
board-violet = Violeta
# en: df0ad373b7ff60d6a8987458fb00c1e4832ef605
board-teal = Verde-azulado
# en: 4f9beff18cc6852b012093ba97421788466bb3bf
board-gray = Cinza
# en: c52dd3a44c600625ec6d6e3a1dc3bcf7fecf50c8
board-colors-of-lane = Cores de { $lane }
# en: 580f671b9dca0b2766eb9f113b7fb73cc6567cf0
board-lane-start-edge = Borda inicial de { $lane }
# en: 446c3fc4f586750fcdcaa6ef32168d5a49d0ff1d
board-lane-end-edge = Borda final de { $lane }
# en: a5912ab4a43981f406eba8185371c4b3651e648b
board-card-in-lane-beside = O cartão ao lado na coluna anterior ou na próxima
# en: a200dd9231cf71181960586345e66a1b8bb3e738
board-move-card-to-lane-before-or = Mover o cartão para a coluna anterior ou para a próxima
# en: f801223b1d000f42a1e7f02ec5f078e77efbbea4
board-lane-name = Nome da coluna
# en: 4a1eabde691b377e61e564f2b21a56ce7c48f862
board-lane-needs-a-name = Uma coluna precisa de um nome.
# en: f2eaf2b4b185176968749b50d7028a1c89357026
board-lane-name-taken = Já existe uma coluna chamada { $lane }.
# en: d1bef7e304cff6b5048ede1892d1cc9c4307b7fd
board-double-click-to-rename = Clique duas vezes para renomear
# en: 141ee07375861e5bb346745bbb11f74b0fcee117
board-double-tap-to-rename = Toque duas vezes para renomear
# en: b0979c4915315a19ae77b53a28bf2ff42ac97034
board-add-lane = Adicionar uma coluna
# same
# en: c6196faeecf27e09514f0812df5e4b0f18a49465
board-lane-total = Total { $sum }
# en: d3f8f7b810c4b08f0b4ac4e47fdf8d265a10d869
board-yyyy-mm-dd = AAAA-MM-DD
# en: a0cb8ea4060e4a90b3f78592285740f7da401615
board-new-lane = Nova coluna
# en: 8bd7cc004028fed2c431bef5632a5f52a14e1af6
board-title-of-card-n = Título do cartão { $n } em { $lane }
# en: bc2748da58d80b5c56727fe18421e38b112a5ae5
board-card-n-tap-chooses-it = Cartão { $n } em { $lane }: toque para selecionar, arraste para mover
# en: 810b76bb164a844386d1a2e79fd6f0580914a82f
board-chosen-cards = Cartões selecionados
# en: 485f5f8bdd8f8be4ce2ca76e2531a5d8114df337
board-project-board = Quadro do projeto
# en: c1781d58aa2f45b844d09310320a3910191ad880
board-to-do-doing-done-owner = A fazer, fazendo e feito, cada tarefa com o responsável e o prazo.
# en: df5ed7c968260c1206d4e522066460822cf75b92
board-sales-pipeline = Funil de vendas
# en: e8005f76e068a5cac180467fb97ac33561c72f62
board-deals-from-inbound-to-won = Negócios da entrada até ganhos ou perdidos, com o valor e a data de fechamento.
# en: 9ce5d6326186a71d12527fe2a55a6ba56518e0ef
board-hiring = Contratação
# en: 9fe2a35ad36e6e3d1a54f763c65f2dabd3ad62f9
board-candidates-from-application-to-hire = Candidatos da inscrição à contratação, com a vaga e o próximo passo.
# en: d52515f227f638ad6d968486abebc20d6729d8c6
board-content-calendar = Calendário de conteúdo
# en: 0f84e77fda32b99ff2b28eebd7adca162dcf5f93
board-pieces-from-idea-to-published = Peças da ideia à publicação, com o canal, o autor e a data.

## the Graph Sketcher

# en: aa2b023024c629a99cfd1e731f01b6ab45ff3eb9
common-graph-sketcher = Criador de Gráficos
# en: 29a184b65cab57768dac7fd2bf422bc583ccc38a
graph-graph = gráfico
# en: da7adcf7006aefe0e4bcc843f143b316650b8c38
graph-blurb = Esboce um gráfico à mão ou plote seus números: eixos que se ajustam sozinhos, pontos, linhas, curvas, preenchimentos e rótulos.
# en: 96f4c6acb9205c006dcfd00358c6c64f772684ed
graph-points-at = { $n ->
        [one] { $n } ponto
        [many] { $n } de pontos
       *[other] { $n } pontos
    }: { $at }
# en: ada5c190d817ccc8b62d11a2fffb3e7a33d90e8e
graph-line-through = uma linha passando por { $at }
# en: 6bb0c66e3faeb949fc5e9521a1d63bce2791aa05
graph-curve-through = uma curva passando por { $at }
# en: ec76f329ef921cf9f59080ae14f79f4e715b8274
graph-area-inside = uma área dentro de { $at }
# en: 53e71747b181bbaa9da44c92a3060e8ac1c2e2c5
graph-fit-of = a linha de tendência por { $n } pontos, { $equation }, r² = { $r2 }
# en: 4a7c3de6cd5f26460e6044da97275e1b7e0e0191
graph-fit-of-none = uma linha de tendência, com poucos pontos para traçá-la
# en: 64548a23c2e52de5b698903a17d49cf373e96911
graph-text-at = em { $at }
# en: 34928b3b6590ff43a47969c1978b3e8d788ad57a
graph-from-to = de { $min } a { $max }
# en: 17cc076a1876f7ba71d0e8553d7b5c552a79d6bb
graph-logarithmic = logarítmico
# en: 4477c11436e3603ed40405e8e1aee247e8fbe8ab
graph-a-graph-of = Um gráfico de { $y } em função de { $x }.
# en: 9fb8c27ed6cd640bdbf9ff043db79e5ab6892852
graph-showing = Mostra { $things }.
# en: ce3be77c03c4e3699f0fd72a41b3ed4e3a5f892e
graph-empty-graph = Um gráfico vazio.
# en: 8598222918d3c6e513d63060cf55e2971ded729a
graph-select = Selecionar
# en: a1b715f56c8eaa0da11921be5c57c91fd6f33262
graph-select-hint = Toque num elemento para selecioná-lo, arraste para movê-lo; arraste um ponto para mover tudo o que está nele.
# en: f79a28423ed1ae0232efb54ad41227d0955084f3
graph-point = Ponto
# en: 2cb011f8f0ec83ce3db5a463eb0f4f700af403a7
graph-point-hint = Toque para marcar um ponto; ele se encaixa na grade e nos pontos que já existem.
# en: ea9676003762818513c636984faeaa0ae356839a
graph-line = Linha
# en: 1bb12300f127520984b850d068759e813ae1d746
graph-line-hint = Toque em cada ponto de uma linha reta e pressione Enter; ou arraste de um ponto ao seguinte.
# en: 916f09aff8581def400950df77b1473df959cb52
graph-curve = Curva
# en: 60849aa12b136858f98bebefffe3553950b205d4
graph-curve-hint = Toque em cada ponto por onde a curva passa e pressione Enter.
# en: c62314b8ebe37e8045e9cb9b5e0bfc2990a42f8e
graph-draw = Mão livre
# en: cfc55a58eea48f674aad5865658df5ca9dc38e23
graph-draw-hint = Desenhe uma linha à mão: ela vira uma curva suave por alguns pontos.
# en: 7adb6736cf2c9ae017b128f98738ffbae0e58655
graph-fill = Preencher
# en: 924fb5a4f77120933e8d73c343ad8183f7f4829e
graph-fill-hint = Toque nos cantos da área a preencher e pressione Enter.
# en: 7c223e513ef22cc035be95c6f951da45bc7ca588
graph-text-hint = Toque onde vai o texto, digite e pressione Enter.
# en: 383b562034b7b1adccbf8411c6382a2e871010ae
graph-line-going = { $n ->
        [one] { $n } ponto até agora: toque no próximo ou pressione Enter quando terminar.
        [many] { $n } de pontos até agora: toque no próximo ou pressione Enter quando terminar.
       *[other] { $n } pontos até agora: toque no próximo ou pressione Enter quando terminar.
    }
# en: af3bf7c7b462dbba3bed03161f8a75ccd438d28d
graph-fill-going = { $n ->
        [one] { $n } canto até agora: toque no próximo ou pressione Enter quando a área estiver pronta.
        [many] { $n } de cantos até agora: toque no próximo ou pressione Enter quando a área estiver pronta.
       *[other] { $n } cantos até agora: toque no próximo ou pressione Enter quando a área estiver pronta.
    }
# en: e95453f449cff877bb770f01b6c69c3bd6c1b5c9
graph-n-chosen = { $n ->
        [one] { $n } elemento selecionado.
        [many] { $n } de elementos selecionados.
       *[other] { $n } elementos selecionados.
    }
# en: b3fc939b27937a99b1790d503c210d425c5dedaf
graph-n-marks = { $n ->
        [one] { $n } elemento.
        [many] { $n } de elementos.
       *[other] { $n } elementos.
    }
# en: 1d0c8304baedcf8e3a78982c2e7c0b04622bf2a0
graph-color = Cor
# en: 99a0efc6cfd85d8ff2732a6718140f822cb90472
graph-style = Estilo
# en: 4290a8030a7f070dc4f4687e2e974924ab63761b
graph-markers = Marcador
# en: 46856bf70223eaada29f04362a03cca97f7cc822
graph-marker-dot = Ponto
# en: 96ddaccf581f483cbbf4d46e00691e51a167fc55
graph-marker-ring = Anel
# en: 82810cb97184cf542141f811b63d90bc5de31d1b
graph-marker-square = Quadrado
# en: 73d3ae245f3ce99d23886a01903eea13c1e58bba
graph-marker-triangle = Triângulo
# en: b3850e04b5cc10929206d2336efa79a041358d57
graph-marker-diamond = Losango
# en: dbfe7362b2b881e1e5fb877d5c3a4872cad26c3a
graph-marker-x = Xis
# en: 2d05d0f179ce47e1e637d115cb0c71e67b625762
graph-marker-plus = Mais
# en: 85a7de6e270547e88998d71994b1464d01295177
graph-marker-star = Estrela
# en: b7152342a267362add3c0d7f69f720f7a9c76c9e
graph-size = Tamanho
# en: c74fd9714e38b26dbf7f58d75f93cfc977a05ba6
graph-small = Pequeno
# en: d404968ea90b07f16774ce75c7978d6ff60962f2
graph-medium = Médio
# en: 738fd1d2452fc31a236c5ad511bfcc46b324365e
graph-large = Grande
# en: 69c0b81540bd6771fbae52b1e5922cfd40155633
graph-weight = Espessura
# en: 027f0b07b1e554f6336a2ee1c76925e8fa897f1a
graph-thin = Fina
# en: 8d4e4ef3ea5252ec5235e4b1dd463ae9c302422c
graph-regular = Normal
# en: 4318f26fa32f5f5e9dd53148b55fa75dbe7f0f2a
graph-thick = Grossa
# en: ea9676003762818513c636984faeaa0ae356839a
graph-line-style = Linha
# en: 2501c652921085b5ea5f2aade691b421f7b90740
graph-straight = Reta
# en: f8d6829ef01efc418c7805a2be2c0305fcf6f07d
graph-curved = Curva
# en: d00635865cda7a6e1f65c03513c7d0ea79557061
graph-solid = Contínua
# en: 7b0a09ba9cd87d5214cfe43bb3a9c318250bffc4
graph-dashed = Tracejada
# en: 14949230a35a3ade109a61fdd81af865d29ea1cd
graph-dotted = Pontilhada
# en: 0cf604cb001bdc6112fda3affb0c7674d1c4481b
graph-arrows = Setas
# en: a8877c31bf1baa8eb2c441c78b9010b32dfcae11
graph-no-arrows = Sem setas
# en: f6bea02b147e1caa97c8932b84cbdbeeee02b07d
graph-arrow-at-end = Seta no fim
# en: e437c9ffdfa7528a92d4477bd723a1e718069239
graph-arrow-at-start = Seta no início
# en: 95731411074f15cfeb488ef727bd7ebb5aad7504
graph-arrows-at-both-ends = Setas nas duas pontas
# en: 4bab2d8fe13fa6ab57f80098b414f0f734c5dd25
graph-more = Mais
# en: 0ca1bd99757329a9ecb45fd4d56a924456329201
graph-show-points-on-line = Mostrar os pontos
# en: 28b8251a5a5a54e595974e4fcb030a865682ab40
graph-show-equation = Mostrar a equação
# en: 74341e3c271df3c784e595b804b1f90be0f80429
graph-label = Rótulo
# en: bc6ddf105538af6666d605bbc28bb1b41c1a3acb
graph-label-right = Rótulo à direita
# en: db106aef9cd2adc10007b2062207c1fe1cf02f45
graph-label-above = Rótulo acima
# en: ed8a03897584a164a7a31b03afda8b9f3096178e
graph-label-below = Rótulo abaixo
# en: 5abe0ba236ce44f6e6265719841ddf7441c13267
graph-label-left = Rótulo à esquerda
# en: d75f36f88797a19683a1b68037a0b63ba522f4c3
graph-axes = Eixos
# en: 88af6d09750562b6fd7a3441fb83f460ab13ec3f
graph-axes-and-titles = Eixos e títulos…
# en: 311b7c952050bf6a2ea79deb8fea27d5425201cc
graph-scale-to-fit = Ajustar escala
# en: 0ebbb479df869bd68e612644575f34473ce20bcb
graph-scale-to-fit-hint = Ajustar os dois eixos aos elementos, em divisões inteiras
# en: a29f0256272e79ca91a1c4e608f09a6264397d12
graph-scale = Escala
# en: 692806f41ffa5069faa8ca1d02903df97f39f4f5
graph-log-x = Eixo horizontal logarítmico
# en: d90d51801881ae1d96f36d88a14c0cc559690348
graph-log-y = Eixo vertical logarítmico
# en: d97d1ee339e4eeaba8cac91dca37c8b4ec8f5501
graph-show = Mostrar
# en: 701c483f813cf119ec80b185a049bcfdc29f9161
graph-grid = Grade
# en: 6771a210ef09451a997d5a5f7b0ba76bd6010571
graph-axes-through-zero = Eixos pelo zero
# en: 8a9493447349d3f3fc546a55bee9d5b3ea45e5f0
graph-hide-axes = Ocultar os eixos
# en: f364135dee5513d928fef0f75fc4683a78943c53
graph-snap-to-grid = Encaixar na grade
# en: 50dfd2a4108c82e99d49592ef7465bcb8036259d
graph-plot-data = Plotar dados
# en: 988d469951e5c80fdd531dd86c510c648053e4ac
graph-plot-data-hint = Cole ou digite números: x na primeira coluna, uma coluna de y para cada série
# en: 551cb33de6b71d6c6cb2115061822be5cf282ade
graph-connect-points = Ligar os pontos de cada série com uma linha
# en: 36d4b773518bffc64872b68f81d4007314d1042c
graph-plot = Plotar
# en: 0a29fe72024fcfa93d9580c33ea218f86506321f
graph-no-numbers-found = Não há linhas de números para plotar.
# en: a1fce0d5d9499ffcaca49473fd449072da7efb95
graph-nothing-to-paste = Não há nada aqui para colar: copie elementos de um gráfico ou linhas de números.
# en: 086f3dfc3b8341b48e8a0c8bfce80a9388b837f8
graph-best-fit-line = Linha de tendência
# en: 2d6e4951541e0a8b1ca9c7701e50e8bd5f06490a
graph-best-fit-line-hint = A reta de mínimos quadrados pelos pontos selecionados
# en: cfdd099c4751f2f9aef2491f411111906956e0f2
graph-arrange = Organizar
# en: 1f65ed95fba62cd5b74b58c2ca9ba63448117160
graph-bring-to-front = Trazer para frente
# en: e259d4e19e695a41e2f10680f2e3f5693711382a
graph-send-to-back = Enviar para trás
# en: 3596f2799d36895bcbea7331635310bcd9a832aa
graph-take-back-point = Desfazer o último ponto
# en: 3716818ced974f594caee3ea5eec6bf303ff9bf9
graph-canvas-label = Gráfico. V seleciona, P marca pontos, L traça linhas, C curvas, D desenha à mão, F preenche e T escreve texto.
# en: fdfcd20fe28fb3db80f8d6783695789a1453c75a
graph-label-words = Texto do rótulo
# en: a334cc03b4bc6fcf9890a5547b3af1dc771c9d00
graph-horizontal-axis = Eixo horizontal
# en: 956bc3083f17ec61513f6298fc8885f9f4e5462c
graph-vertical-axis = Eixo vertical
# en: 3f66052a107eaf9bae7cad0f61fb462f47ec2c47
graph-from = De
# en: ae79ea1e9c6391a9ed83a2e18a031b835feec0c9
graph-to = Até
# en: dc416e1088e4bf094dfc9abe0210e0288f5a169e
graph-step = Intervalo
# en: 89a4a5fdbece4ecd2490fd9392c018fc6dd9524f
graph-what-it-shows = O que o gráfico mostra, em palavras
# en: c7967d3e56cae1f36e9dd66634aa2502992ee7e2
graph-axes-dialog-hint = Deixe o intervalo vazio para um valor redondo; apague uma faixa para ajustá-la aos elementos.
# en: 6be0133049936d1d7c78c84adcecfe747fa3114e
graph-points-csv = Pontos (CSV)
# en: b55a9212dee882beeb5939ea081adf654eb1a48c
graph-supply-and-demand = Oferta e demanda
# en: e5586cb6a67314fe12bf23837cef409c806f66ae
graph-supply-and-demand-blurb = Duas linhas que se cruzam no equilíbrio, com os excedentes preenchidos.
# en: 545e0ae29101998ce667a10319526b846c76df45
graph-scatter-with-fit = Dispersão com linha de tendência
# en: 42919f306229b24ba8cff621d0b2ac9fe970c260
graph-scatter-with-fit-blurb = Horas de estudo e notas da prova, com a reta de mínimos quadrados e sua equação.
# en: c02f2799ca92d2952678c1beaa53128c67878afa
graph-sales-by-quarter = Vendas por trimestre
# en: 00cf86d304b7a79e5b36e283b4a8202fa25e1742
graph-sales-by-quarter-blurb = Dois anos de vendas trimestrais, com uma linha pelos pontos de cada ano.
# en: 8af646bc328e896ece998603c24d9e2e8f11da5e
graph-growth-on-log-axis = Crescimento em eixo log
# en: e9ced9df598de64b4356e17c986a3d10a64928f4
graph-growth-on-log-axis-blurb = Dobrar contra multiplicar por dez num eixo logarítmico, onde o crescimento constante é uma reta.
# en: 8550b3bc081e3445523f56057f76d7c29a33b6e8
graph-cooling-curve = Curva de resfriamento
# en: c185044ed958ddb8c205a04c04a81f75e38f2fca
graph-cooling-curve-blurb = Uma xícara de café esfriando até a temperatura ambiente, com o momento de beber marcado.
# en: 724a8b82e19b5a9b8a8c011bcec73a5bc3631f07
graph-damped-wave = Onda amortecida
# en: 773af0a58dcbb4b8eb0a1378bc9b0d3b34dae854
graph-damped-wave-blurb = Uma curva que passa pelo zero em eixos que se cruzam na origem, dentro do envelope a que ela se reduz.
# en: fbfedb149030b932500f11119442aefb7947c335
graph-hike-profile = Perfil da trilha
# en: ded320f056884c7f08f3fb5c247e17897fd09cff
graph-hike-profile-blurb = Altitude por distância como uma curva preenchida, o cume com estrela, uma seta e uma nota.

## the 3D Builder

# en: f8f6f0eba31a194491dde49168c86a9f1d698e24
common-3d-builder = Criador 3D
# en: 1d06a0d76f000e6edd18de492383983feefced4e
solid-model = modelo
# en: 23bf6283c6b00db89e28ed239d7285f525e708ba
solid-blurb = Construa em 3D com caixas, esferas, cilindros e cones: gire, coloque num slide ou baixe para imprimir.
# en: 1d0c8304baedcf8e3a78982c2e7c0b04622bf2a0
solid-color = Cor
# en: 69bd4ef9fbd0894a22759c3766b859defbdedbc8
solid-view = Ver
# en: cfdd099c4751f2f9aef2491f411111906956e0f2
solid-arrange = Organizar
# en: d97d1ee339e4eeaba8cac91dca37c8b4ec8f5501
solid-show = Mostrar
# en: 70d15fd4980a406cd9662fc719775152017a684c
solid-size-and-place = Tamanho e posição
# en: 74341e3c271df3c784e595b804b1f90be0f80429
solid-label = Rótulo
# en: 525f61b6729229b1a8854a9e50bcaa52ea96b131
solid-where = Onde
# en: b7152342a267362add3c0d7f69f720f7a9c76c9e
solid-size = Tamanho
# en: a58ddf50c5ea5c03802da919dd5953bbf82ebd74
solid-width = Largura
# en: df0e298e356261439795d0d435ce0ce576604c65
solid-depth = Profundidade
# en: 3f608b4935ead643d43b2642dc4ec863d170aa1d
solid-height = Altura
# en: eccb3de65a029a474883a691fe35a603aebceff1
solid-turn-degrees = Giro, em graus
# en: 239ca5767afac9641593464ce02bc454d6ac07a9
solid-shape-box-cap = Caixa
# en: 0446c388357cab81d46e66a31d5d9027ad43b6b3
solid-shape-sphere-cap = Esfera
# en: 817b354dc01a34895eab0c37e21af38dc0850d08
solid-shape-cylinder-cap = Cilindro
# same
# en: 90bd7b949241349cf7be92ea54e98d6eb282106f
solid-shape-cone-cap = Cone
# en: 38d1f195f5e8773874200e74a28ab6c7fd257580
solid-shape-pyramid-cap = Pirâmide
# en: 3f43a7562d8ad575b438bc851af5501162ad1355
solid-shape-wedge-cap = Cunha
# en: 96ddaccf581f483cbbf4d46e00691e51a167fc55
solid-shape-torus-cap = Anel
# en: c7d8a6d722a1ec9a16fae165177c418d4fd63175
solid-shape-box = caixa
# en: f29544086ea860cead72e52b2bdef700f87656ed
solid-shape-sphere = esfera
# en: 24a1ee580226194f3d83936e5f5b569d2f9c3edf
solid-shape-cylinder = cilindro
# same
# en: be60dc73b521441d68ed9e6f23e3b28cf3c17920
solid-shape-cone = cone
# en: 94da2f4c97cd7580d04059b630347e1cfcd0b51d
solid-shape-pyramid = pirâmide
# en: fdf3115b607a6c6c6be0e476dbc3eff195b287d0
solid-shape-wedge = cunha
# en: 5c7d283db5846bba7f892a55ece205a74d7cfd98
solid-shape-torus = anel
# en: 78988010b890ce6f4d2136481f392787ec6d6106
solid-color-red = vermelha
# en: ef0ebbb77298e1fbd81f756a4efc35b977c93dae
solid-color-orange = laranja
# en: 96de5543d183d7de52ac5fa21c46fc811f673f89
solid-color-yellow = amarela
# en: bc74f4f071a5a33f00ab88a6d6385b5e6638b86c
solid-color-green = verde
# en: 4c9a82ce72ca2519f38d0af0abbb4cecb9fceca9
solid-color-blue = azul
# en: afaed75406bd414820cea4a5119f90c259c05755
solid-color-purple = roxa
# en: 61e2f51ca8bab57ee8ea8bf4e59be45caf1b4dd9
solid-color-gray = cinza
# en: 528cef87d0bfb947548ab94679d1e5765f19089a
solid-color-white = branca
# en: 34118050b206b7ee3e5bcb8e4adbe8c17630020d
solid-color-plain = Padrão
# en: e8cd22beeb823428e7e0ae83fc7e3656b6bafc6f
solid-colored-thing = { $thing } na cor { $color }
# en: c2d11a74d4620eabde1a946804c7eb037614b85b
solid-on-the-floor = { $thing }, no chão
# en: 9a26cff0fcf30d9c3b667e5935a14bec0284264b
solid-on-top-of = { $thing }, sobre { $other }
# en: 6bad05972d57d26495adcaf87f193f9878ef0971
solid-empty-model = Um modelo vazio.
# en: 9feac15b3d9111fff0458ee52e0ad753035a6f68
solid-model-of = Um modelo de { $things }.
# en: b71dbf7fee3712ed110f8e1777752ffef30ec384
solid-model-of-n = { $n ->
        [one] Um modelo de { $n } sólido.
        [many] Um modelo de { $n } de sólidos.
       *[other] Um modelo de { $n } sólidos.
    }
# en: f6a623dfba4b963d58831387f5177381c1814016
solid-n-chosen = { $n ->
        [one] { $n } sólido selecionado.
        [many] { $n } de sólidos selecionados.
       *[other] { $n } sólidos selecionados.
    }
# en: 5238933d8da41985024a52546cf7447dd94be22c
solid-n-chosen-hint = { $n ->
        [one] { $n } sólido selecionado: arraste-o, ou arraste com Alt para erguê-lo; as setas o movem, Enter mostra o tamanho.
        [many] { $n } de sólidos selecionados: arraste-os, ou arraste com Alt para erguê-los; as setas os movem.
       *[other] { $n } sólidos selecionados: arraste-os, ou arraste com Alt para erguê-los; as setas os movem.
    }
# en: 1b6dcc16c0e28d8401709b434636fb32d8288f3f
solid-hint = Arraste o espaço vazio para girar a vista; toque num sólido para selecioná-lo; adicione um pelo menu Adicionar ou com B, S, Y, C, P, W ou O.
# en: 2b47b9491779da87943a2555e7b9e345bb42b59f
solid-canvas-label = Modelo 3D. Arraste para girar a vista, toque num sólido para selecioná-lo, as setas o movem, Q e E giram a vista.
# en: 0c7351501d82bf4042b77ae5b93b3cac36aa2f2c
solid-turn-view-left = Girar para a esquerda
# en: eca3cd943f15f780639db63ad3e10ad7aee94ec8
solid-turn-view-right = Girar para a direita
# en: 9d597493304aed540ed1f806581a50f570082497
solid-look-from-above = Vista de cima
# en: 8704d0ad6894c3283aeea27477be3e5bfb0868e4
solid-look-from-front = Vista de frente
# en: 242cb352c019dfbd6ca9ae01e6f089f6d13e54f2
solid-reset-view = Redefinir a vista
# en: cc68ebe643f85c96f5462addce3008c2bdd34f05
solid-perspective = Perspectiva
# en: 7db82f74092fc3160e6bc0d9e9bd4849c5c06c0f
solid-floor = Chão
# en: c38f16def27e0cdb199ff2c2bfc9a9d7cfce8a70
solid-spin-when-presented = Girar ao apresentar
# en: b606d0537acf2aa7ab3796e8930a194e06246324
solid-move-across-floor = Mover os sólidos selecionados
# en: e63abbf16141d8372df740c2c2fbbfe2af0199c6
solid-grow-or-shrink = Aumentar ou diminuir os sólidos selecionados
# en: b7e9586ddd311c70a440880709b23b5f2eb52ace
solid-show-label = Mostrar o rótulo
# en: 8981a907207e6831555a62cf81d7213145831d83
solid-turn-solid = Girar os sólidos selecionados
# en: d9ac1c69e8fe50fcb3542a8de34a5da78348696d
solid-nothing-to-paste = Não há nada aqui para colar: copie sólidos de um modelo.
# en: b3c82845a309ae5e0f47745396bfec50dcca8e50
solid-stl-for-printing = STL, para impressão 3D
# en: 964550d5c4dd110634b5ab736b96299e5b4e5332
solid-obj-for-3d-programs = OBJ, para programas 3D
# en: 4302de6ea128340a7d0c337c408796fa871f48ae
solid-tpl-desk = Uma mesa com luminária
# en: 27437f9b4c4042dd5de7272c7f19898f0e2a9792
solid-tpl-desk-blurb = Um tampo sobre quatro pernas, uma luminária, uma caneca e um caderno.
# en: c850ef1fbbbeb45a1225c9c17b5bfc7ee3e210f9
solid-tpl-house = Uma casinha
# en: 3a2f7af255d8abf743b0fb1a7cf833822f481c80
solid-tpl-house-blurb = Paredes, um telhado em pirâmide, uma porta, janelas, uma chaminé e uma árvore.
# en: d9a600dec3941b931f5f7d8732eae64a2072f959
solid-tpl-snowman = Um boneco de neve
# en: 961e9318ac636afb31267a6b0e05d2fecf31ab8d
solid-tpl-snowman-blurb = Três esferas empilhadas, um cone de nariz, um chapéu e um anel de cachecol.
# en: a4411b4945d2ea48d628d9abfd0b68203ff9b44e
solid-tpl-stairs = Escada até um patamar
# en: 55e8c8b2d084b7e8326c4152136f36fca4fc4fce
solid-tpl-stairs-blurb = Quatro degraus até um patamar, com pilares.
# en: ca792f4c8ecc54f71f2a33dcc33d2960cf4d2653
solid-tpl-bracket = Um suporte de prateleira
# en: e08ff9e72a6b49f0b0201cd974391d789f11e23d
solid-tpl-bracket-blurb = Um braço, uma placa de parede e um reforço em milímetros, pronta para baixar como STL.
# en: 265bc03bad41aeadf539d5ff9725ab1d3cb97b6f
solid-tpl-water = Uma molécula de água
# en: 77c93bd82b94276d5064d76fe2276e58966cc8dd
solid-tpl-water-blurb = Oxigênio e dois hidrogênios, vistos de lado, sem chão.
