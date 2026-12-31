# Проверка GitHub и Pages для yaeery

## Репозитории

Если репозитории уже созданы, проверьте параметры. Повторно создавать их не нужно.

1. На [GitHub → New repository](https://github.com/new) выберите личный аккаунт yaeery. Создайте **CSharpLearning** с видимостью Public без README, лицензии и .gitignore, чтобы принять первый локальный push. В Settings → Pages → Build and deployment выберите GitHub Actions. Если настройка недоступна до первого коммита, включите её после push и перезапустите workflow.
2. Создайте **CSharpLearningData** с видимостью Private. Включите Add README для начального коммита. Если репозиторий пуст, выберите creating a new file, создайте README.md и сделайте Commit changes в main. Каталог users появится при первой записи. В этом репозитории не нужны Pages, Actions и секреты.
3. В [Settings → Collaborators](https://github.com/yaeery/CSharpLearningData/settings/access) нажмите Add people, выберите второго участника. Он должен принять приглашение. Оба участника технически могут менять все профили и читать историю. Тестовые коммиты останутся в истории. Используйте пустое хранилище без реальных учебных профилей.

## Токены

Каждый участник на своём устройстве открывает [Tokens (classic)](https://github.com/settings/tokens), выбирает Generate new token → Generate new token (classic), задаёт короткий срок и scope repo. Подтвердите создание. У Classic PAT широкие права на доступные аккаунту репозитории. Предпочтителен отдельный учебный аккаунт. Токен вводится только в поле Classic PAT доверенной локальной сборки. Не присылайте токены, дампы сети или снимки экрана с секретами. Не добавляйте их в файлы, команды, Actions или настройки репозитория. Отклоните сохранение пароля браузером. Для отзыва выберите Delete в списке токенов. Выход из приложения удаляет ссылку на токен, но не отзывает его на GitHub.

## Сценарий с реальным API

Сначала проверьте форму на http://127.0.0.1:5091/CSharpLearning/ . Для другой машины соберите ту же версию локально или используйте уже проверенную публикацию. Адрес 127.0.0.1 указывает на текущее устройство. Не открывайте локальный сервер в интернет.

1. В профиле браузера A введите свой PAT, владелец данных всегда yaeery. Нажмите «Войти и прочитать». Сверьте логин и числовой ID. При первом входе файл отсутствует. Нажмите «Записать тестовую попытку». Ожидаются 1 попытка, 10 XP, SHA и сообщение о проверке чтением. Убедитесь в GitHub, что создан users/<ID>.json.
2. В независимом профиле B войдите тем же аккаунтом. Сверьте SHA и счётчик. Запишите вторую попытку. В A нажмите «Прочитать». Должны появиться 2 попытки, новый SHA и 10 XP.
3. В A и B прочитайте одинаковую версию. Нажмите запись в обоих окнах без промежуточного чтения. Для воспроизводимого конфликта можно дождаться подтверждения в A и затем записать из B со старым SHA. При 409 приложение перечитывает файл, объединяет попытки и повторяет PUT. В одном окне ожидается ненулевой счётчик конфликтов. После чтения в обоих окнах ожидаются 4 попытки, 10 XP и одинаковый SHA. При тесте на непустом тестовом профиле считайте прирост относительно начального значения.
4. Второй участник в третьем профиле вводит собственный PAT, оставляя yaeery владельцем. После записи должен появиться другой users/<ID>.json с одной попыткой. Повторно прочитайте первый профиль, его SHA не должен измениться.
5. Нажмите «Выйти» в каждом окне и отзовите тестовые токены. Для отчёта достаточно количества файлов, попыток, XP, числа конфликтов и результата сравнения SHA. При ошибке сообщите HTTP-код. Не пересылайте секреты.

## Публикация владельцем

Из корня csharplingo проверьте git rev-parse --show-toplevel. Если показан домашний каталог, сначала выполните git init -b main в csharplingo и повторите проверку. Не выполняйте git add из домашнего каталога.

Для пустого публичного репозитория после проверки изменений используйте:

```powershell
git add .github .gitignore README.md docs global.json build.ps1 serve.cjs src tests
git diff --cached --stat
git diff --cached --check
git commit -m "Verify browser compiler and GitHub profile sync"
git remote add origin https://github.com/yaeery/CSharpLearning.git
git push -u origin main
```

Если origin уже существует, проверьте git remote -v. Если удалённая ветка содержит коммиты, сначала согласуйте историю без force push. В Actions → CSharpLingo Pages проверьте build, deploy и smoke. Последняя задача запускает Chrome на https://yaeery.github.io/CSharpLearning/ без токенов. Повторить можно через node tests/browser.cjs --pages. При задержке обновления Pages перезапустите smoke после обновления сайта. Проверяйте содержимое сайта и доверие ко всем проектам на том же origin до работы с PAT.

Документация GitHub по [доступу](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/repository-access-and-collaboration/inviting-collaborators-to-a-personal-repository), [PAT](https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens) и [Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).